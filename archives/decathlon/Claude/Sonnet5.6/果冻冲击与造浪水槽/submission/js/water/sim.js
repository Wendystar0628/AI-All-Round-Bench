// GPU water solver: owns the buffers, records fixed substeps and reads ball
// states and contact events back for sound.
import {
  SIM_WGSL, PARTICLE_STRIDE, BALL_STRIDE, WHITE_STRIDE, MAX_WHITE, MAX_EVENTS, BRICK,
} from './shaders.js';
import { H, NX, NY, NZ, TANK, WATER_DEPTH, DT, PADDLE, MAX_BALLS, BALL_RADIUS, terrainHeight } from './params.js';
import { shader } from '../gpu.js';
import { mulberry32 } from '../jelly/mesh.js';

const FN = (NX + 1) * (NY + 1) * (NZ + 1);
const CN = NX * NY * NZ;
const BRICKS = Math.ceil(NX / BRICK) * Math.ceil(NY / BRICK) * Math.ceil(NZ / BRICK);
const PARAM_SLOT = 256;
const MAX_PENDING = 24;
const PRESSURE_ITERATIONS = 44;
const SORT_EVERY = 6;

const KERNELS = [
  'clearGrid', 'p2g', 'gridUpdate', 'classify', 'divergence', 'sorRed', 'sorBlack', 'project', 'extrapolate', 'g2p',
  'ballForces', 'ballPairs', 'emitWhite', 'emitWake', 'updateWhite', 'sortClear', 'sortCount', 'sortScan', 'sortMove',
];

// particles on a jittered 2x2x2 lattice per cell, at rest below the water line
function buildParticles() {
  const rng = mulberry32(20261223);
  const out = [];
  const s = H / 2;
  const x0 = PADDLE.rest + 0.006;
  for (let y = s / 2; y < WATER_DEPTH; y += s) {
    for (let z = s / 2; z < TANK.width; z += s) {
      for (let x = x0; x < TANK.length - 0.004; x += s) {
        const px = x + (rng() - 0.5) * s * 0.4;
        const py = y + (rng() - 0.5) * s * 0.4;
        const pz = z + (rng() - 0.5) * s * 0.4;
        if (py < terrainHeight(px, pz) + 0.003) continue;
        out.push(px, py, pz);
      }
    }
  }
  const count = out.length / 3;
  const data = new ArrayBuffer(count * PARTICLE_STRIDE);
  const f = new Float32Array(data);
  const u = new Uint32Array(data);
  const stride = PARTICLE_STRIDE / 4;
  for (let i = 0; i < count; i++) {
    f[i * stride] = out[i * 3];
    f[i * stride + 1] = out[i * 3 + 1];
    f[i * stride + 2] = out[i * 3 + 2];
    u[i * stride + 3] = Math.floor(rng() * 4294967295);
    f[i * stride + 7] = 8;
  }
  return { count, data };
}

export class TankSim {
  constructor(device) {
    this.device = device;
    this.balls = 0;
    this.pending = [];
    this.stepIndex = 0;
    this.time = 0;
    this.events = [];
    this.ballStates = [];
    this.whiteHead = 0;
    this.whiteRate = 0;
    this.staging = [];
    this.generation = 0;
  }

  async init() {
    const device = this.device;
    const S = GPUBufferUsage.STORAGE, D = GPUBufferUsage.COPY_DST, C = GPUBufferUsage.COPY_SRC;
    const make = (size, usage = S | D, label) => device.createBuffer({ size: Math.ceil(size / 16) * 16, usage, label });
    const initial = buildParticles();
    this.count = initial.count;
    this.initial = initial.data;
    const pbytes = this.count * PARTICLE_STRIDE;
    this.buffers = {
      params: make(PARAM_SLOT * MAX_PENDING, GPUBufferUsage.UNIFORM | D, 'params'),
      particles: make(pbytes, S | D | C, 'particles'),
      sorted: make(pbytes, S | C, 'sorted'),
      acc: make(FN * 6 * 4),
      vel: make(FN * 3 * 4),
      pressure: make(CN * 4, S | D | C),
      rhs: make(CN * 4),
      cellType: make(CN * 4),
      cellCount: make(CN * 4, S | D),
      bricks: make(BRICKS * 4),
      balls: make(MAX_BALLS * BALL_STRIDE, S | D | C, 'balls'),
      events: make(16 + MAX_EVENTS * 16, S | D | C, 'events'),
      white: make(MAX_WHITE * WHITE_STRIDE, S | D, 'white'),
      whiteHead: make(16, S | D | C),
      ext: make(FN * 3 * 8),
      solidVel: make(CN * 16),
    };
    this.rest = {
      particles: make(pbytes, C | D, 'rest particles'),
      pressure: make(CN * 4, C | D, 'rest pressure'),
    };

    const order = ['particles', 'sorted', 'acc', 'vel', 'pressure', 'rhs', 'cellType', 'cellCount', 'bricks', 'balls', 'events', 'white', 'whiteHead', 'ext', 'solidVel'];
    const layout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 48 } },
        ...order.map((_, i) => ({ binding: i + 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } })),
      ],
    });
    this.bindGroup = device.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: { buffer: this.buffers.params, size: 48 } },
        ...order.map((name, i) => ({ binding: i + 1, resource: { buffer: this.buffers[name] } })),
      ],
    });
    const module = shader(device, SIM_WGSL, 'water sim');
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
    const pipelines = await Promise.all(KERNELS.map((entryPoint) => device.createComputePipelineAsync({ layout: pipelineLayout, compute: { module, entryPoint }, label: entryPoint })));
    this.pipelines = Object.fromEntries(KERNELS.map((k, i) => [k, pipelines[i]]));

    await this._settle();
  }

  // let the lattice relax once and keep the result as the calm initial state
  async _settle() {
    const { device } = this;
    device.queue.writeBuffer(this.buffers.particles, 0, this.initial);
    this._clearState();
    for (let i = 0; i < 260; i++) {
      this.queueStep({ paddleX: PADDLE.rest, paddleV: 0, damping: i < 180 ? 0.03 : 0.006, foam: 0 });
      if (this.pending.length >= 20) {
        this.submit();
        await device.queue.onSubmittedWorkDone();
      }
    }
    this.submit();
    const encoder = device.createCommandEncoder();
    encoder.copyBufferToBuffer(this.buffers.particles, 0, this.rest.particles, 0, this.count * PARTICLE_STRIDE);
    encoder.copyBufferToBuffer(this.buffers.pressure, 0, this.rest.pressure, 0, CN * 4);
    device.queue.submit([encoder.finish()]);
    await device.queue.onSubmittedWorkDone();
    this.initial = null;
    this.reset();
  }

  _clearState() {
    const { device } = this;
    const encoder = device.createCommandEncoder();
    for (const name of ['pressure', 'balls', 'events', 'white', 'whiteHead', 'cellCount']) encoder.clearBuffer(this.buffers[name]);
    device.queue.submit([encoder.finish()]);
    this.balls = 0;
    this.pending.length = 0;
    this.stepIndex = 0;
    this.time = 0;
    this.events.length = 0;
    this.ballStates = [];
    this.whiteHead = 0;
    this.whiteRate = 0;
    this.lastReadStep = 0;
    this.generation++;
  }

  reset() {
    this._clearState();
    const encoder = this.device.createCommandEncoder();
    encoder.copyBufferToBuffer(this.rest.particles, 0, this.buffers.particles, 0, this.count * PARTICLE_STRIDE);
    encoder.copyBufferToBuffer(this.rest.pressure, 0, this.buffers.pressure, 0, CN * 4);
    this.device.queue.submit([encoder.finish()]);
  }

  // ---- balls ---------------------------------------------------------------
  writeBall(index, { position, velocity = [0, 0, 0], omega = [0, 0, 0], density, color, group = 0, radius = BALL_RADIUS }) {
    // commands already queued must run before the new ball appears
    this.submit();
    const data = new Float32Array(BALL_STRIDE / 4);
    data.set([position[0], position[1], position[2], radius], 0);
    data.set([velocity[0], velocity[1], velocity[2], density], 4);
    data.set([omega[0], omega[1], omega[2], 0], 8);
    data.set([0, 0, 0, 1], 12);
    data.set([color[0], color[1], color[2], 1], 16);
    data.set([0, -1, 0, group], 20);
    this.device.queue.writeBuffer(this.buffers.balls, index * BALL_STRIDE, data);
    this.balls = Math.max(this.balls, index + 1);
  }

  clearBalls() {
    this.submit();
    this.device.queue.writeBuffer(this.buffers.balls, 0, new Float32Array(MAX_BALLS * BALL_STRIDE / 4));
    this.balls = 0;
    this.ballStates = [];
    this.generation++;
  }

  setDensity(index, density) {
    this.submit();
    this.device.queue.writeBuffer(this.buffers.balls, index * BALL_STRIDE + 28, new Float32Array([density]));
  }

  // ---- stepping ------------------------------------------------------------
  queueStep({ paddleX, paddleV, damping = 0.0004, foam = 3.4, splash = 1 }) {
    this.pending.push({ paddleX, paddleV, damping, foam, splash, step: this.stepIndex, time: this.time });
    this.stepIndex++;
    this.time += DT;
    if (this.pending.length >= MAX_PENDING) this.submit();
  }

  submit() {
    if (!this.pending.length) return;
    const { device } = this;
    const data = new ArrayBuffer(PARAM_SLOT * this.pending.length);
    this.pending.forEach((p, i) => {
      const f = new Float32Array(data, i * PARAM_SLOT, 12);
      const u = new Uint32Array(data, i * PARAM_SLOT, 12);
      f[0] = DT;
      f[1] = p.time;
      u[2] = this.count;
      u[3] = this.balls;
      f[4] = p.paddleX;
      f[5] = p.paddleV;
      f[6] = 0.09;
      f[7] = p.damping;
      u[8] = p.step;
      u[9] = 7;
      f[10] = p.splash;
      f[11] = p.foam;
    });
    device.queue.writeBuffer(this.buffers.params, 0, data);

    const encoder = device.createCommandEncoder();
    let pass = encoder.beginComputePass();
    const P = this.pipelines;
    const groups = Math.ceil(this.count / 128);
    const faces = Math.ceil(FN / 256);
    const cells = Math.ceil(CN / 256);
    const sx = Math.ceil(Math.ceil(NX / 2) / 8), sy = Math.ceil(NY / 8);
    this.pending.forEach((p, i) => {
      const offset = [i * PARAM_SLOT];
      const run = (name, x, y = 1, z = 1) => {
        pass.setPipeline(P[name]);
        pass.setBindGroup(0, this.bindGroup, offset);
        pass.dispatchWorkgroups(x, y, z);
      };
      run('clearGrid', Math.ceil((FN * 6) / 256));
      run('p2g', groups);
      run('gridUpdate', faces);
      run('classify', cells);
      run('divergence', cells);
      for (let k = 0; k < PRESSURE_ITERATIONS; k++) {
        run('sorRed', sx, sy, NZ);
        run('sorBlack', sx, sy, NZ);
      }
      run('project', faces);
      run('extrapolate', faces);
      run('g2p', groups);
      if (this.balls) {
        run('ballForces', this.balls);
        run('ballPairs', 1);
        run('emitWake', this.balls);
      }
      if (p.foam > 0) run('emitWhite', groups);
      run('updateWhite', Math.ceil(MAX_WHITE / 128));
      if (p.step % SORT_EVERY === 0) {
        run('sortClear', Math.ceil(BRICKS / 256));
        run('sortCount', groups);
        run('sortScan', 1);
        run('sortMove', groups);
        pass.end();
        encoder.copyBufferToBuffer(this.buffers.sorted, 0, this.buffers.particles, 0, this.count * PARTICLE_STRIDE);
        pass = encoder.beginComputePass();
      }
    });
    pass.end();
    device.queue.submit([encoder.finish()]);
    this.pending.length = 0;
  }

  // ---- readback ------------------------------------------------------------
  // Copies events and ball states; resolves when they have arrived on the CPU.
  readback() {
    const { device } = this;
    const eventBytes = 16 + MAX_EVENTS * 16, ballBytes = MAX_BALLS * BALL_STRIDE;
    let staging = this.staging.pop();
    if (!staging) staging = device.createBuffer({ size: eventBytes + ballBytes + 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const encoder = device.createCommandEncoder();
    encoder.copyBufferToBuffer(this.buffers.events, 0, staging, 0, eventBytes);
    encoder.copyBufferToBuffer(this.buffers.balls, 0, staging, eventBytes, ballBytes);
    encoder.copyBufferToBuffer(this.buffers.whiteHead, 0, staging, eventBytes + ballBytes, 16);
    encoder.clearBuffer(this.buffers.events, 0, 16);
    device.queue.submit([encoder.finish()]);
    const generation = this.generation;
    const balls = this.balls;
    const at = this.stepIndex;
    return staging.mapAsync(GPUMapMode.READ).then(() => {
      const bytes = staging.getMappedRange();
      if (generation === this.generation) {
        const n = Math.min(MAX_EVENTS, new Uint32Array(bytes, 0, 1)[0]);
        const ev = new Float32Array(bytes, 16, MAX_EVENTS * 4);
        const kinds = ['entry', 'clack', 'thud', 'wall'];
        for (let i = 0; i < n; i++) {
          if (this.events.length < 200) this.events.push({ type: kinds[ev[i * 4]] || 'clack', speed: ev[i * 4 + 1], x: ev[i * 4 + 2], ball: ev[i * 4 + 3] });
        }
        const b = new Float32Array(bytes, eventBytes, MAX_BALLS * BALL_STRIDE / 4);
        this.ballStates = [];
        for (let i = 0; i < balls; i++) {
          const o = i * (BALL_STRIDE / 4);
          if (b[o + 19] < 0.5) continue;
          this.ballStates.push({ index: i, position: [b[o], b[o + 1], b[o + 2]], velocity: [b[o + 4], b[o + 5], b[o + 6]], density: b[o + 7], submerged: b[o + 11], level: b[o + 21] });
        }
        const head = new Uint32Array(bytes, eventBytes + ballBytes, 1)[0];
        const steps = Math.max(1, at - (this.lastReadStep ?? 0));
        this.whiteRate = Math.max(0, head - this.whiteHead) / (steps * DT);
        this.whiteHead = head;
        this.lastReadStep = at;
      }
      staging.unmap();
      this.staging.push(staging);
    });
  }

  takeEvents() {
    return this.events.splice(0);
  }
}
