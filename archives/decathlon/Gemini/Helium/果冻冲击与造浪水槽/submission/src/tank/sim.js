// Scene 2 GPU Wave Tank Solver Orchestrator:
// Owns all GPU storage buffers, compute pipelines, wavemaker actuator physics,
// 5-group multi-density sphere presets, and deterministic substepping!

import { createBuffer, createShaderModuleChecked } from '../core/gpu.js';
import { clamp, makeRng } from '../core/math.js';
import { TANK_COMPUTE_WGSL, TANK_GRID } from './shaders.js';

// Exact mirror of WGSL terrainHeight() for CPU particle spawning & sphere placement
export function evalTerrainHeightCPU(x, z) {
  const lz = TANK_GRID.LZ;
  let h = 0.045;
  const s = (e0, e1, v) => {
    const t = clamp((v - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  h += 0.012 * Math.sin(x * 5.2 + z * 1.4) * s(0.5, 1.5, x) * (1 - s(4.2, 5.8, x));
  const rampUp = s(2.85, 4.95, x);
  const rampDown = 1 - 0.36 * s(5.25, 6.22, x);
  const zBias = 1.08 + (0.56 - 1.08) * s(0.28, lz - 0.25, z);
  h += 0.44 * rampUp * rampDown * zBias;
  const mx = (x - 4.45) / 0.78;
  const mz = (z - 0.56) / 0.50;
  h += 0.22 * Math.exp(-(mx * mx + mz * mz) * 1.45);
  const m2x = (x - 5.25) / 0.48;
  const m2z = (z - 1.24) / 0.38;
  h += 0.12 * Math.exp(-(m2x * m2x + m2z * m2z) * 1.5);
  return clamp(h, 0.03, 0.72);
}

export const SPHERE_GROUPS = [
  { name: '轻量浮球', color: [0.99, 0.22, 0.12], defaultDensity: 0.22 }, // Vivid Coral-Vermilion
  { name: '轻质浮球', color: [1.00, 0.82, 0.04], defaultDensity: 0.58 }, // Bright Canary-Gold
  { name: '中性悬浮', color: [0.04, 0.86, 0.54], defaultDensity: 1.00 }, // Luminous Jade-Emerald
  { name: '偏重缓沉', color: [0.12, 0.50, 1.00], defaultDensity: 1.48 }, // Bright Royal Cobalt
  { name: '高密沉球', color: [0.18, 0.21, 0.26], defaultDensity: 2.90 }, // Forged Dark Gunmetal Steel
];

export class TankSimulator {
  constructor(device, sound = null) {
    this.device = device;
    this.sound = sound;

    this.NX = TANK_GRID.NX;
    this.NY = TANK_GRID.NY;
    this.NZ = TANK_GRID.NZ;
    this.waterCount = 0;
    this.sphereCount = TANK_GRID.MAX_SPHERES;

    // Live interactive parameters
    this.params = {
      waveEnabled: false,
      waveAmp: 0.62,     // 0.08 .. 1.00
      waveFreq: 0.68,    // Hz
      densities: SPHERE_GROUPS.map((g) => g.defaultDensity),
    };

    // Dynamic wavemaker state (shared identically with renderer!)
    this.simTime = 0;
    this.wavePhase = 0;
    this.ampSmoothed = 0;
    this.paddleX = 0.56;
    this.paddleTilt = 0.0;
    this.paddleVx = 0.0;
    this.paddleVtilt = 0.0;
    this.waveStrengthOverride = null; // used by demo choreography

    // Sound readback staging (non-blocking, polled lightly only when interactive)
    this._readbackBusy = false;
    this._readbackTick = 0;
    this.lastStats = { splash: 0, waveEnergy: 0, wallSlap: 0 };

    // Uniform buffer (128 bytes — 24 floats aligned)
    this.uSim = device.createBuffer({
      size: 128,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // Build all simulation storage buffers
    const { MAX_WATER, MAX_DIFFUSE, MAX_SPHERES } = TANK_GRID;
    const S_STORAGE = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;

    this.waterBuf = device.createBuffer({ label: 'water', size: MAX_WATER * 32, usage: S_STORAGE });
    this.sphereBuf = device.createBuffer({ label: 'spheres', size: MAX_SPHERES * 64, usage: S_STORAGE });
    this.diffuseBuf = device.createBuffer({ label: 'diffuse', size: MAX_DIFFUSE * 32, usage: S_STORAGE });
    this.diffuseCtrBuf = device.createBuffer({ label: 'diffuseCtr', size: 16, usage: S_STORAGE });
    this.statsReadBuf = device.createBuffer({ label: 'statsRead', size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });

    const { NX, NY, NZ } = this;
    const nU = (NX + 1) * NY * NZ;
    const nV = NX * (NY + 1) * NZ;
    const nW = NX * NY * (NZ + 1);
    const nC = NX * NY * NZ;

    this.accBuf = device.createBuffer({ label: 'accBuf', size: (2 * (nU + nV + nW) + nC) * 4, usage: S_STORAGE });
    this.velBuf = device.createBuffer({ label: 'velBuf', size: (2 * (nU + nV + nW)) * 4, usage: S_STORAGE });
    this.cellType = device.createBuffer({ size: nC * 4, usage: S_STORAGE });
    this.pressure = device.createBuffer({ size: nC * 4, usage: S_STORAGE });
    this.divField = device.createBuffer({ size: nC * 4, usage: S_STORAGE });
    this.rhoField = device.createBuffer({ size: nC * 4, usage: S_STORAGE });
    this.sphereImp = device.createBuffer({ size: MAX_SPHERES * 16, usage: S_STORAGE });

    this._nGridMax = Math.max(nU, nV, nW, nC);
    this._nCells = nC;

    // Tiny staging arrays for particle / sphere resets
    this._zeroDiffuse = new Float32Array(MAX_DIFFUSE * 8);
    this._uData = new Float32Array(32);
    this._uDataU32 = new Uint32Array(this._uData.buffer);

    // Pre-generate initial water particle buffer deterministically once (instant resets!)
    this._initWaterData = this._generateInitialWater();
  }

  _generateInitialWater() {
    const rng = makeRng(20261218);
    const dx = TANK_GRID.DX;
    // 6-ish particles per fluid cell using jittered sub-cell spacing
    const sp = dx * 0.56; // ~ 5.7 particles/cell -> ~185k - 220k particles!
    const tmp = [];
    const xStart = 0.60;
    const xEnd = TANK_GRID.LX - 0.04;
    const zStart = 0.04;
    const zEnd = TANK_GRID.LZ - 0.04;
    const yEnd = TANK_GRID.REST_HEIGHT;

    for (let z = zStart; z < zEnd; z += sp) {
      for (let y = 0.05; y < yEnd; y += sp) {
        for (let x = xStart; x < xEnd; x += sp) {
          const px = x + (rng() - 0.5) * sp * 0.68;
          const py = y + (rng() - 0.5) * sp * 0.68;
          const pz = z + (rng() - 0.5) * sp * 0.68;
          if (px < 0.36 || px > TANK_GRID.LX - 0.03 || pz < 0.03 || pz > TANK_GRID.LZ - 0.03) continue;
          if (py < evalTerrainHeightCPU(px, pz) + 0.02 || py > yEnd) continue;
          if (tmp.length / 8 >= TANK_GRID.MAX_WATER) break;
          tmp.push(px, py, pz, 0, 0, 0, 0, 0);
        }
      }
    }
    this.waterCount = tmp.length / 8;
    // Exact analytical initial packing density (particles per dx^3 cell) — unaffected by reef mound volume!
    this.restDensity = Math.pow(dx / sp, 3);
    return new Float32Array(tmp);
  }

  _buildSpheresBuffer(mode = 'drop-above') {
    const rng = makeRng(mode === 'drop-above' ? 4242 : 7788);
    const data = new Float32Array(TANK_GRID.MAX_SPHERES * 16);
    const R = TANK_GRID.SPHERE_RADIUS;
    const perGroup = 7;

    let idx = 0;
    for (let g = 0; g < 5; g++) {
      for (let k = 0; k < perGroup; k++) {
        // Stagger across tank length (x=0.95..4.65) and depth (z=0.30..1.43) so all 5 colors read cleanly!
        const col = idx % 7;
        const row = Math.floor(idx / 7);
        const x = 1.08 + col * 0.56 + (rng() - 0.5) * 0.28 + (g % 2) * 0.14;
        const z = 0.28 + (row / 4.0) * (TANK_GRID.LZ - 0.56) + (rng() - 0.5) * 0.18;
        let y, vy;
        if (mode === 'calm-stratified') {
          const rho = this.params.densities[g];
          y = rho < 0.5 ? TANK_GRID.REST_HEIGHT + 0.06 :
              rho < 0.85 ? TANK_GRID.REST_HEIGHT - 0.02 :
              rho < 1.15 ? 0.65 + (rng() - 0.5) * 0.18 :
              rho < 1.9 ? 0.42 + (rng() - 0.5) * 0.15 :
              evalTerrainHeightCPU(x, z) + R + 0.04;
          vy = 0;
        } else {
          // Dramatic higher staggered entry drop -> juicy air cavities, splash crowns, rebound jets & bubble curtains!
          const layerOffset = (4 - g) * 0.12 + (rng() - 0.5) * 0.14;
          y = TANK_GRID.REST_HEIGHT + 0.42 + layerOffset + (k % 2) * 0.16;
          vy = -3.0 - rng() * 1.1;
        }
        const o = idx * 16;
        data[o + 0] = clamp(x, 0.85, TANK_GRID.LX - 0.55);
        data[o + 1] = clamp(y, evalTerrainHeightCPU(x, z) + R + 0.02, TANK_GRID.LY - R - 0.08);
        data[o + 2] = clamp(z, R + 0.08, TANK_GRID.LZ - R - 0.08);
        data[o + 3] = R;
        data[o + 4] = (rng() - 0.5) * 0.25;
        data[o + 5] = vy;
        data[o + 6] = (rng() - 0.5) * 0.18;
        data[o + 7] = this.params.densities[g];
        data[o + 8] = 0; data[o + 9] = 0; data[o + 10] = 0; data[o + 11] = g;
        data[o + 12] = 0; data[o + 13] = 0; data[o + 14] = 0; data[o + 15] = 1;
        idx++;
      }
    }
    return data;
  }

  async init() {
    const mod = await createShaderModuleChecked(this.device, TANK_COMPUTE_WGSL, 'tank-compute');

    this.bgl0 = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    });
    this.bgl1 = this.device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }],
    });
    this.bgl2 = this.device.createBindGroupLayout({
      entries: Array.from({ length: 6 }, (_, i) => ({
        binding: i, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' },
      })),
    });

    const layout = this.device.createPipelineLayout({ bindGroupLayouts: [this.bgl0, this.bgl1, this.bgl2] });
    const mk = (ep) => this.device.createComputePipeline({ layout, compute: { module: mod, entryPoint: ep } });

    this.pClear = mk('csClearGrid');
    this.pP2G = mk('csP2G');
    this.pNorm = mk('csNormalizeAndForces');
    this.pDiv = mk('csComputeDivergence');
    this.pPRB = mk('csPressureRB');
    this.pProj = mk('csProjectVelocity');
    this.pG2P = mk('csG2PAdvect');
    this.pDiffuse = mk('csStepDiffuse');
    this.pSpheres = mk('csStepSpheres');

    this.bg0 = this.device.createBindGroup({
      layout: this.bgl0,
      entries: [
        { binding: 0, resource: { buffer: this.uSim } },
        { binding: 1, resource: { buffer: this.waterBuf } },
        { binding: 2, resource: { buffer: this.sphereBuf } },
        { binding: 3, resource: { buffer: this.diffuseBuf } },
        { binding: 4, resource: { buffer: this.diffuseCtrBuf } },
      ],
    });
    this.bg1 = this.device.createBindGroup({
      layout: this.bgl1,
      entries: [{ binding: 0, resource: { buffer: this.accBuf } }],
    });
    this.bg2 = this.device.createBindGroup({
      layout: this.bgl2,
      entries: [this.velBuf, this.cellType, this.pressure, this.divField, this.rhoField, this.sphereImp]
        .map((b, i) => ({ binding: i, resource: { buffer: b } })),
    });

    this.reset('drop-above');
  }

  reset(sphereMode = 'drop-above') {
    this.simTime = 0;
    this.wavePhase = 0;
    this.ampSmoothed = 0;
    this.paddleX = 0.56;
    this.paddleTilt = 0;
    this.paddleVx = 0;
    this.paddleVtilt = 0;
    this.lastStats = { splash: 0, waveEnergy: 0, wallSlap: 0 };

    this.device.queue.writeBuffer(this.waterBuf, 0, this._initWaterData);
    this.device.queue.writeBuffer(this.sphereBuf, 0, this._buildSpheresBuffer(sphereMode));
    this.device.queue.writeBuffer(this.diffuseBuf, 0, this._zeroDiffuse);
    this.device.queue.writeBuffer(this.diffuseCtrBuf, 0, new Uint32Array([0, 0, 0, 0]));
    this.device.queue.writeBuffer(this.pressure, 0, new Float32Array(this._nCells));
    this.device.queue.writeBuffer(this.rhoField, 0, new Float32Array(this._nCells));
  }

  dropSpheres() {
    this.device.queue.writeBuffer(this.sphereBuf, 0, this._buildSpheresBuffer('drop-above'));
  }

  _updateWavemaker(dt) {
    const targetAmp = this.waveStrengthOverride !== null
      ? this.waveStrengthOverride
      : (this.params.waveEnabled ? this.params.waveAmp : 0.0);

    // Smooth ramp-up / ramp-down so switching wavemaker on/off feels physically continuous
    const rate = targetAmp > this.ampSmoothed ? 1.35 : 2.1;
    this.ampSmoothed += (targetAmp - this.ampSmoothed) * clamp(dt * rate, 0, 1);

    const omega = Math.PI * 2 * this.params.waveFreq;
    this.wavePhase += omega * dt;

    // Clean progressive shoaling wave drive: scale stroke inversely with frequency (keeping 0.62 Hz = 1.0x!)
    // so high frequencies send crisp short-wavelength chop instead of exploding straight up the paddle face!
    const freqFactor = clamp(0.62 / Math.max(0.28, this.params.waveFreq), 0.54, 1.08);
    const stroke = this.ampSmoothed * 0.34 * freqFactor;
    const s1 = Math.sin(this.wavePhase);
    const c1 = Math.cos(this.wavePhase);
    const s2 = Math.sin(2.0 * this.wavePhase - 0.45);
    const c2 = Math.cos(2.0 * this.wavePhase - 0.45);
    const steep = this.ampSmoothed * 0.08;

    const disp = stroke * (s1 + steep * s2);
    const vel = stroke * omega * (c1 + steep * 2.0 * c2);

    // Piston-dominant stroke pushes water cleanly across the full flume & moves deep bottom steel balls!
    const xBase = 0.56;
    this.paddleX = clamp(xBase + disp * 0.78, 0.18, 0.94);
    this.paddleTilt = clamp(disp * 0.16, -0.18, 0.22);
    this.paddleVx = vel * 0.78;
    this.paddleVtilt = vel * 0.16;
  }

  _writeUniforms(dt, rbColor, substepIdx) {
    const u = this._uData;
    const u32 = this._uDataU32;
    u[0] = dt;
    u[1] = this.simTime;
    u32[2] = this.waterCount;
    u32[3] = this.sphereCount;

    u[4] = this.paddleX;
    u[5] = this.paddleTilt;
    u[6] = this.paddleVx;
    u[7] = this.paddleVtilt;

    u[8] = this.ampSmoothed;
    // Lively plunging crests when wavemaker runs; smooth natural viscous settling after motor stops
    u[9] = this.ampSmoothed > 0.04 ? 0.94 : 0.62;
    u32[10] = rbColor;
    u32[11] = substepIdx;

    u[12] = TANK_GRID.SPHERE_RADIUS;
    u[13] = -9.81;
    u[14] = this.restDensity;
    u[15] = 1.50; // smooth stable SOR relaxation factor

    u[16] = this.params.densities[0];
    u[17] = this.params.densities[1];
    u[18] = this.params.densities[2];
    u[19] = this.params.densities[3];
    u[20] = this.params.densities[4];
    u[21] = 0; u[22] = 0; u[23] = 0;

    this.device.queue.writeBuffer(this.uSim, 0, u);
  }

  // Enqueue 1 full step (2–3 substeps per 1/60s = rock-solid CFL even on crashing plunging breakers!)
  step(encoder, dt, substeps = 2) {
    const h = clamp(dt, 0.001, 1 / 45) / substeps;
    const gGrid = Math.ceil(this._nGridMax / 256);
    const gCell = Math.ceil(this._nCells / 256);
    const gWater = Math.ceil(this.waterCount / 256);
    const gDiff = Math.ceil(TANK_GRID.MAX_DIFFUSE / 256);
    const rbX = Math.ceil(this.NX / 8);
    const rbY = Math.ceil(this.NY / 8);
    const rbZ = Math.ceil(this.NZ / 4);

    // Note: since uniform writes are queued before encoder.submit(), if substeps > 1 we write
    // separate mini-submissions OR use dynamic offsets. To keep frame-exact deterministic state
    // cleanly, let's submit each substep with its exact updated paddle position via queue!
    // (Caller passes null encoder or we flush `substeps` encoders right here for ultra-clean accuracy!)
    void encoder;
    for (let s = 0; s < substeps; s++) {
      this.simTime += h;
      this._updateWavemaker(h);

      const enc = this.device.createCommandEncoder({ label: `tank-sub-${s}` });
      this._writeUniforms(h, 0, s);

      const run = (pipe, x, y = 1, z = 1) => {
        const pass = enc.beginComputePass();
        pass.setBindGroup(0, this.bg0);
        pass.setBindGroup(1, this.bg1);
        pass.setBindGroup(2, this.bg2);
        pass.setPipeline(pipe);
        pass.dispatchWorkgroups(x, y, z);
        pass.end();
      };

      run(this.pClear, gGrid);
      run(this.pP2G, gWater);
      run(this.pNorm, gGrid);
      run(this.pDiv, gCell);

      // 22 Red-Black SOR Gauss-Seidel iterations -> rock-solid incompressibility & crisp wave speeds!
      // Write dynamic rbColor via queue between tiny passes? Better: alternate using 2 pre-filled uniform buffers!
      if (!this._uRB) {
        this._uRB = [
          this.device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
          this.device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
        ];
        this._bgRB = [0, 1].map((rb) => this.device.createBindGroup({
          layout: this.bgl0,
          entries: [
            { binding: 0, resource: { buffer: this._uRB[rb] } },
            { binding: 1, resource: { buffer: this.waterBuf } },
            { binding: 2, resource: { buffer: this.sphereBuf } },
            { binding: 3, resource: { buffer: this.diffuseBuf } },
            { binding: 4, resource: { buffer: this.diffuseCtrBuf } },
          ],
        }));
      }
      this._uDataU32[10] = 0;
      this.device.queue.writeBuffer(this._uRB[0], 0, this._uData);
      this._uDataU32[10] = 1;
      this.device.queue.writeBuffer(this._uRB[1], 0, this._uData);

      {
        const pPass = enc.beginComputePass();
        pPass.setBindGroup(1, this.bg1);
        pPass.setBindGroup(2, this.bg2);
        pPass.setPipeline(this.pPRB);
        for (let it = 0; it < 20; it++) {
          pPass.setBindGroup(0, this._bgRB[0]);
          pPass.dispatchWorkgroups(rbX, rbY, rbZ);
          pPass.setBindGroup(0, this._bgRB[1]);
          pPass.dispatchWorkgroups(rbX, rbY, rbZ);
        }
        pPass.end();
      }

      run(this.pProj, gGrid);
      run(this.pG2P, gWater);
      run(this.pSpheres, 1);
      run(this.pDiffuse, gDiff);

      this.device.queue.submit([enc.finish()]);
    }

    // Light non-blocking audio readback every ~8 frames (never blocks video export!)
    this._readbackTick++;
    if (this.sound && !this.sound.exportMuted && !this._readbackBusy && this._readbackTick % 8 === 0) {
      this._pollAudioStats();
    }
  }

  _pollAudioStats() {
    this._readbackBusy = true;
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.diffuseCtrBuf, 0, this.statsReadBuf, 0, 16);
    // Reset accumulator slots 1..3 (keep writeIdx slot 0 intact!)
    enc.clearBuffer(this.diffuseCtrBuf, 4, 12);
    this.device.queue.submit([enc.finish()]);
    this.statsReadBuf.mapAsync(GPUMapMode.READ).then(() => {
      const arr = new Uint32Array(this.statsReadBuf.getMappedRange());
      const splash = arr[1] / 100.0;
      const energy = arr[2] / 6000.0;
      const slap = arr[3] / 100.0;
      this.statsReadBuf.unmap();
      this._readbackBusy = false;
      this.lastStats = { splash, waveEnergy: energy, wallSlap: slap };
      if (this.sound && !this.sound.exportMuted) {
        if (splash > 0.35) this.sound.playSplash(Math.min(1, splash * 0.45));
        if (slap > 0.45) this.sound.playSplash(Math.min(0.85, slap * 0.35));
        this.sound.updateWaveBed(Math.min(1, this.ampSmoothed * 0.85), Math.min(1, energy));
      }
    }).catch(() => { this._readbackBusy = false; });
  }
}
