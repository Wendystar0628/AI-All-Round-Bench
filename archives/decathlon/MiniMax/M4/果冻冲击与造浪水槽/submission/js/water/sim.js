/* 水体仿真：FLIP 粒子—网格混合方法，全部在 WebGPU 计算着色器上求解 */
(function (root) {
  'use strict';
  const M = root.M3;

  const SUB_MAX = 4;        // 每个物理步最多的子步数（每个子步一份 uniform）
  const JACOBI = 36;        // 压力泊松方程的 Jacobi 迭代次数（偶数）

  class WaterSim {
    constructor(device, C) {
      this.device = device;
      this.C = C;
      const W = root.WaterWGSL.build(C);
      this.W = W;
      const d = device;
      const N = C.CX * C.CY * C.CZ;
      this.nFluid = 0; this.nRigid = 0; this.nTotal = 0;
      this.nBalls = C.nBalls;
      this.groupOf = new Uint8Array(C.nBalls);
      this.ballStart = new Uint32Array(C.nBalls);
      this.ballCount = new Uint32Array(C.nBalls);
      this.ballMass = new Float32Array(C.nBalls);
      const mk = (size, usage) => d.createBuffer({ size: Math.max(16, size), usage });
      const ST = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
      // 粒子数在初始化时确定，先按上限分配
      const maxFluid = 8 * N, maxRigid = C.nBalls * 600;
      this.bufP = mk((maxFluid + maxRigid) * 48, ST);
      this.bufPP = mk((maxFluid + maxRigid) * 16, ST);
      this.bufB = mk(C.nBalls * 80, ST);
      this.bufBP = mk(C.nBalls * 80, ST);
      this.bufBF = mk(C.nBalls * 80, ST);
      this.bufAcc = mk((W.NN * 5 + W.NC) * 4, ST);
      this.bufCell = mk(W.NC * 16, ST);
      this.bufVel = mk(W.NN * 2 * 16, ST);
      this.bufPress = mk(W.NC * 2 * 4, ST);
      this.readBuf = d.createBuffer({ size: C.nBalls * 80, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      this.readBusy = false;

      const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
      void VF;
      const g0 = d.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
          ...[1, 2, 3, 4].map((b) => ({ binding: b, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } })),
        ],
      });
      const g1 = d.createBindGroupLayout({
        entries: [0, 1, 2, 3].map((b) => ({ binding: b, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } })),
      });
      const layout = d.createPipelineLayout({ bindGroupLayouts: [g0, g1] });
      const mod = d.createShaderModule({ code: W.sim });
      this.pipes = {};
      for (const name of ['clearGrid', 'p2g', 'gridPrep', 'cellPrep', 'jacobiAB', 'jacobiBA', 'projectA', 'g2p', 'rigidFit', 'rigidMove', 'rigidParticles', 'fluidOut']) {
        this.pipes[name] = d.createComputePipeline({ layout, compute: { module: mod, entryPoint: name } });
      }
      this.simU = []; this.simBG = [];
      for (let s = 0; s < SUB_MAX; s++) {
        const u = d.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        this.simU.push(u);
        this.simBG.push(d.createBindGroup({
          layout: g0,
          entries: [
            { binding: 0, resource: { buffer: u } },
            { binding: 1, resource: { buffer: this.bufP } }, { binding: 2, resource: { buffer: this.bufPP } },
            { binding: 3, resource: { buffer: this.bufB } }, { binding: 4, resource: { buffer: this.bufBF } },
          ],
        }));
      }
      this.gridBG = d.createBindGroup({
        layout: g1,
        entries: [this.bufAcc, this.bufCell, this.bufVel, this.bufPress].map((b, i) => ({ binding: i, resource: { buffer: b } })),
      });
      this.uniform = new ArrayBuffer(64);
      this.u32 = new Uint32Array(this.uniform);
      this.f32 = new Float32Array(this.uniform);
      this.paddleX = C.paddleX0; this.paddleU = 0;
      this.density = C.density.slice();
    }

    // 初始化：静止水体 + 全部小球（停在场外等待释放）
    init() {
      const C = this.C, d = this.device;
      const rng = M.rng(20240607);
      const maxFluid = 8 * C.CX * C.CY * C.CZ;
      const buf = new ArrayBuffer(maxFluid * 48);
      const f = new Float32Array(buf), u = new Uint32Array(buf);
      let n = 0;
      const i0 = Math.ceil(C.paddleX0 / C.DX - 1e-6);
      const jTop = Math.round(C.rest / C.DX);
      for (let k = 1; k < C.CZ - 1; k++) for (let j = 1; j <= jTop; j++) for (let i = i0; i < C.CX - 1; i++) {
        const cx = (i + 0.5) * C.DX, cy = (j + 0.5) * C.DX, cz = (k + 0.5) * C.DX;
        if (cy < C.DX + C.terrain(cx, cz) + 0.3 * C.DX) continue;
        for (let a = 0; a < 8; a++) {
          const ox = (a & 1), oy = ((a >> 1) & 1), oz = ((a >> 2) & 1);
          const o = n * 12;
          f[o] = (i + (ox + 0.15 + 0.7 * rng()) / 2) * C.DX;
          f[o + 1] = (j + (oy + 0.15 + 0.7 * rng()) / 2) * C.DX;
          f[o + 2] = (k + (oz + 0.15 + 0.7 * rng()) / 2) * C.DX;
          u[o + 3] = 0; f[o + 7] = 0;
          n++;
        }
      }
      this.nFluid = n;
      // 小球粒子：与水粒子同样的 2×2×2 分层采样，落在球内的点
      const R = C.ballR, s = C.DX / 2;
      let total = n;
      const start = n;
      for (let b = 0; b < C.nBalls; b++) {
        this.ballStart[b] = total;
        let cnt = 0;
        const m = Math.ceil(R / s) + 1;
        for (let kk = -m; kk <= m; kk++) for (let jj = -m; jj <= m; jj++) for (let ii = -m; ii <= m; ii++) {
          const x = (ii + 0.5) * s, y = (jj + 0.5) * s, z = (kk + 0.5) * s;
          if (x * x + y * y + z * z > R * R) continue;
          if (total >= maxFluid + this.nBalls * 600) break;
          const o = total * 12;
          f[o] = 0; f[o + 1] = -10; f[o + 2] = 0; u[o + 3] = 2;
          f[o + 8] = x; f[o + 9] = y; f[o + 10] = z; f[o + 11] = b;
          total++; cnt++;
        }
        this.ballCount[b] = cnt;
        this.groupOf[b] = b % C.nGroups;
      }
      this.nRigid = total - start;
      this.nTotal = total;
      d.queue.writeBuffer(this.bufP, 0, buf, 0, total * 48);
      const pp = new Float32Array(total * 4);
      for (let i = 0; i < total; i++) { pp[i * 4] = f[i * 12]; pp[i * 4 + 1] = f[i * 12 + 1]; pp[i * 4 + 2] = f[i * 12 + 2]; }
      d.queue.writeBuffer(this.bufPP, 0, pp);
      this._writeBalls(true);
      d.queue.writeBuffer(this.bufPress, 0, new Float32Array(this.W.NC * 2));
      this.paddleX = C.paddleX0; this.paddleU = 0;
    }

    ballMassOf(b) { return this.density[this.groupOf[b]] * (4 / 3) * Math.PI * Math.pow(this.C.ballR, 3); }

    _writeBalls(reset) {
      const d = this.device, C = this.C;
      const buf = new ArrayBuffer(this.nBalls * 80);
      const f = new Float32Array(buf), u = new Uint32Array(buf);
      for (let b = 0; b < this.nBalls; b++) {
        const o = b * 20;
        if (reset) { f[o] = 1.0; f[o + 1] = -5; f[o + 2] = C.LZ / 2; f[o + 3] = C.ballR; f[o + 7] = 1; u[o + 11] = 0; }
        f[o + 12] = this.ballMassOf(b);
        u[o + 16] = this.ballStart[b]; u[o + 17] = this.ballCount[b]; u[o + 18] = this.groupOf[b];
      }
      d.queue.writeBuffer(this.bufB, 0, buf);
      d.queue.writeBuffer(this.bufBP, 0, buf);
    }

    setDensity(g, rho) {
      this.density[g] = rho;
      const one = new Float32Array(1);
      for (let b = 0; b < this.nBalls; b++) {
        if (this.groupOf[b] !== g) continue;
        one[0] = this.ballMassOf(b);
        this.device.queue.writeBuffer(this.bufB, b * 80 + 48, one);
      }
    }

    // 释放一颗球：放在 c 处，初速度 v
    release(b, c, v) {
      const buf = new ArrayBuffer(80);
      const f = new Float32Array(buf), u = new Uint32Array(buf);
      f[0] = c[0]; f[1] = c[1]; f[2] = c[2]; f[3] = this.C.ballR;
      f[7] = 1;
      f[8] = v[0]; f[9] = v[1]; f[10] = v[2]; f[12] = this.ballMassOf(b);
      u[11] = 1;
      u[16] = this.ballStart[b]; u[17] = this.ballCount[b]; u[18] = this.groupOf[b];
      this.device.queue.writeBuffer(this.bufB, b * 80, buf);
    }

    // 把一个物理步（nSub 个子步）的全部计算编码进 encoder
    encodeStep(encoder, nSub, dt, time, damping) {
      const C = this.C, W = this.W;
      nSub = Math.min(SUB_MAX, nSub);
      const h = dt / nSub;
      const wgP = Math.ceil(this.nTotal / 64), wgN = Math.ceil(W.NN / 64), wgC = Math.ceil(W.NC / 64), wgB = Math.ceil(this.nBalls / 32);
      for (let s = 0; s < nSub; s++) {
        const u32 = this.u32, f32 = this.f32;
        u32[0] = C.CX; u32[1] = C.CY; u32[2] = C.CZ; u32[3] = this.nFluid;
        f32[4] = C.DX; f32[5] = h; f32[6] = 9.81; f32[7] = 0.96;
        f32[8] = this.paddleX; f32[9] = this.paddleU; f32[10] = time + s * h; f32[11] = s;
        f32[12] = this.nBalls; f32[13] = C.ballR; f32[14] = C.DX + C.rest; f32[15] = damping;
        this.device.queue.writeBuffer(this.simU[s], 0, this.uniform);
      }
      for (let s = 0; s < nSub; s++) {
        const p = encoder.beginComputePass();
        p.setBindGroup(0, this.simBG[s]); p.setBindGroup(1, this.gridBG);
        const run = (name, groups) => { p.setPipeline(this.pipes[name]); p.dispatchWorkgroups(groups); };
        run('clearGrid', Math.max(wgN, wgC));
        run('p2g', wgP);
        run('gridPrep', wgN);
        run('cellPrep', wgC);
        for (let it = 0; it < JACOBI; it++) run(it % 2 === 0 ? 'jacobiAB' : 'jacobiBA', wgC);
        run('projectA', wgN);
        run('g2p', wgP);
        run('rigidFit', wgB);
        run('rigidMove', wgB);
        run('rigidParticles', Math.ceil(this.nRigid / 64));
        run('fluidOut', Math.ceil(this.nFluid / 64));
        p.end();
      }
    }

    // 复制上一物理步的球状态（渲染插值用）
    copyBallPrev(encoder) { encoder.copyBufferToBuffer(this.bufB, 0, this.bufBP, 0, this.nBalls * 80); }

    // 异步读回球状态（音效、界面用）
    async readBalls() {
      if (this.readBusy) return null;
      this.readBusy = true;
      try {
        const enc = this.device.createCommandEncoder();
        enc.copyBufferToBuffer(this.bufB, 0, this.readBuf, 0, this.nBalls * 80);
        this.device.queue.submit([enc.finish()]);
        await this.readBuf.mapAsync(GPUMapMode.READ);
        const f = new Float32Array(this.readBuf.getMappedRange().slice(0));
        this.readBuf.unmap();
        return f;
      } catch (e) { return null; } finally { this.readBusy = false; }
    }
  }

  WaterSim.JACOBI = JACOBI;
  root.WaterSim = WaterSim;
})(typeof window !== 'undefined' ? window : globalThis);
