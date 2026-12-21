'use strict';

const TankTerrain = {
  height(x, z) {
    const ramp = 0.86 * Math3.smoothstep(1.55, 4.65, x) * (0.78 + 0.22 * Math.cos(z * 0.86));
    const mound = 0.24 * Math.exp(-((x + 1.9) ** 2 / 2.2 + (z + 1.35) ** 2 / 1.35));
    return 0.10 + ramp + mound;
  },
};

class WaterSim {
  constructor(device) {
    this.device = device;
    this.nx = 48; this.ny = 24; this.nz = 24;
    this.dx = 0.25;
    this.cells = this.nx * this.ny * this.nz;
    this.gridMin = [-6, 0, -3];
    this.gridMax = [6, 6, 3];
    this.particleCount = 16800;
    this.maxBalls = 20;
    this.sprayPerBall = 192;
    this.sprayCount = this.maxBalls * this.sprayPerBall;
    this.densityRes = [96, 64, 48];
    this.densityThreshold = 0.055;
    this.time = 0;
    this.dt = 1 / 120;
    this.waveEnabled = false;
    this.waveTarget = 0;
    this.waveAmp = 0;
    this.frequency = 0.72;
    this.phase = 0;
    this.paddleX = -5.55;
    this.paddleVel = 0;
    this.demoWave = false;
    this.densities = [0.42, 1.0, 1.55, 2.7, 4.2];
    this.colors = [[1.0, 0.66, 0.16, 1], [0.20, 0.92, 0.68, 1], [0.20, 0.52, 1.0, 1], [1.0, 0.25, 0.22, 1], [0.62, 0.38, 1.0, 1]];
    this.params = new Float32Array(24);
    this.createBuffers();
    this.createPipelines();
    this.reset();
  }

  createBuffers() {
    const d = this.device;
    const storage = (size, extra = 0) => d.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | extra });
    this.uniformBuffer = d.createBuffer({ size: this.params.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.particleBuffer = storage(this.particleCount * 48, GPUBufferUsage.COPY_SRC);
    this.gridAtomicBuffer = storage(this.cells * 5 * 4, GPUBufferUsage.COPY_SRC);
    this.surfaceBuffer = storage(this.nx * this.nz * 4);
    this.surfaceFloatBuffer = storage(this.nx * this.nz * 4, GPUBufferUsage.COPY_SRC);
    this.gridOldBuffer = storage(this.cells * 16, GPUBufferUsage.COPY_SRC);
    this.gridVelBuffer = storage(this.cells * 16, GPUBufferUsage.COPY_SRC);
    this.divergenceBuffer = storage(this.cells * 4, GPUBufferUsage.COPY_SRC);
    this.pressureA = storage(this.cells * 4, GPUBufferUsage.COPY_SRC);
    this.pressureB = storage(this.cells * 4, GPUBufferUsage.COPY_SRC);
    this.ballBuffer = storage(this.maxBalls * 144, GPUBufferUsage.COPY_SRC);
    this.ballForceBuffer = storage(this.maxBalls * 16);
    this.sprayBuffer = storage(this.sprayCount * 48);
    this.densityAtomicBuffer = storage(this.densityRes[0] * this.densityRes[1] * this.densityRes[2] * 16, GPUBufferUsage.COPY_SRC);
    this.renderObjectBuffer = storage((this.maxBalls + 1) * 64);
    this.renderObjectCount = this.maxBalls + 1;
    this.densityTexture = d.createTexture({ size: this.densityRes, dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
    this.densityView = this.densityTexture.createView({ dimension: '3d' });
    this.zeroGrid = new ArrayBuffer(this.cells * 5 * 4);
    this.zeroSurface = new ArrayBuffer(this.nx * this.nz * 4);
    this.zeroPressure = new ArrayBuffer(this.cells * 4);
    this.zeroDensity = new ArrayBuffer(this.densityRes[0] * this.densityRes[1] * this.densityRes[2] * 16);
    this.zeroForce = new ArrayBuffer(this.maxBalls * 16);
    this.zeroSpray = new ArrayBuffer(this.sprayCount * 48);
  }

  createPipelines() {
    const d = this.device;
    const make = (code, entry, bindings) => {
      const module = d.createShaderModule({ code });
      const pipeline = d.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: entry } });
      const group = d.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: bindings.map((resource, i) => ({ binding: i, resource })) });
      return { pipeline, group };
    };
    const u = { buffer: this.uniformBuffer };
    const b = (buf) => ({ buffer: buf });

    this.splatPipe = make(WaterShaders.SPLAT, 'main', [u, b(this.particleBuffer), b(this.gridAtomicBuffer), b(this.surfaceBuffer)]);
    this.surfaceConvertPipe = make(WaterShaders.SURFACE_CONVERT, 'main', [u, b(this.surfaceBuffer), b(this.surfaceFloatBuffer)]);
    this.gridInitPipe = make(WaterShaders.GRID_INIT, 'main', [u, b(this.gridAtomicBuffer), b(this.gridOldBuffer), b(this.gridVelBuffer)]);
    this.divergencePipe = make(WaterShaders.DIVERGENCE, 'main', [u, b(this.gridOldBuffer), b(this.divergenceBuffer)]);
    this.pressureAPipe = make(WaterShaders.PRESSURE, 'main', [u, b(this.gridOldBuffer), b(this.pressureA), b(this.pressureB), b(this.divergenceBuffer)]);
    this.pressureBPipe = make(WaterShaders.PRESSURE, 'main', [u, b(this.gridOldBuffer), b(this.pressureB), b(this.pressureA), b(this.divergenceBuffer)]);
    this.projectPipe = make(WaterShaders.PROJECT, 'main', [u, b(this.pressureA), b(this.gridOldBuffer), b(this.gridVelBuffer)]);
    this.particlePipe = make(WaterShaders.PARTICLE_UPDATE, 'main', [u, b(this.particleBuffer), b(this.gridOldBuffer), b(this.gridVelBuffer), b(this.surfaceBuffer), b(this.ballBuffer), b(this.ballForceBuffer), b(this.gridAtomicBuffer)]);
    this.relaxPipe = make(WaterShaders.RELAX, 'main', [u, b(this.particleBuffer), b(this.gridAtomicBuffer)]);
    this.ballPipe = make(WaterShaders.BALL_UPDATE, 'main', [u, b(this.ballBuffer), b(this.surfaceBuffer), b(this.gridVelBuffer), b(this.ballForceBuffer), b(this.sprayBuffer)]);
    this.sprayPipe = make(WaterShaders.SPRAY_UPDATE, 'main', [u, b(this.sprayBuffer), b(this.surfaceBuffer)]);
    this.densitySplatPipe = make(WaterShaders.DENSITY_SPLAT, 'main', [u, b(this.particleBuffer), b(this.densityAtomicBuffer)]);
    this.densityConvertPipe = make(WaterShaders.DENSITY_CONVERT, 'main', [u, b(this.densityAtomicBuffer), this.densityView]);
    this.objectPipe = make(WaterShaders.PREPARE_OBJECTS, 'main', [u, b(this.ballBuffer), b(this.renderObjectBuffer)]);
  }

  reset() {
    this.time = 0;
    this.waveAmp = 0;
    this.phase = 0;
    this.paddleX = -5.55;
    this.paddleVel = 0;
    this.demoWave = false;
    this.waveEnabled = false;
    this.waveTarget = 0;
    const data = new Float32Array(this.particleCount * 12);
    const points = [];
    for (let iy = 0; iy < 15; iy++) {
      for (let iz = 0; iz < 25; iz++) {
        for (let ix = 0; ix < 50; ix++) {
          const h = Math3.hash(ix + iz * 71 + iy * 1913 + 17);
          const h2 = Math3.hash(ix * 3 + iz * 97 + iy * 401 + 91);
          const h3 = Math3.hash(ix * 7 + iz * 13 + iy * 631 + 33);
          const x = -5.86 + (ix + 0.5 + (h - 0.5) * 1.30) * (11.72 / 50);
          const z = -2.86 + (iz + 0.5 + (h2 - 0.5) * 1.30) * (5.72 / 25);
          const y = 0.16 + (iy + 0.5 + (h3 - 0.5) * 1.10) * (2.92 / 15);
          if (y >= TankTerrain.height(x, z) + 0.12) points.push({ x, y, z, h });
        }
      }
    }
    let n = 0;
    const put = (x, y, z, seed) => {
      const o = n * 12;
      data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = 0;
      data[o + 4] = 0; data[o + 5] = 0; data[o + 6] = 0; data[o + 7] = 1;
      data[o + 8] = 0; data[o + 9] = seed; data[o + 10] = 0; data[o + 11] = 1;
      n++;
    };
    if (points.length >= this.particleCount) {
      for (let i = 0; i < this.particleCount; i++) {
        const p = points[Math.floor(i * points.length / this.particleCount)];
        put(p.x, p.y, p.z, p.h);
      }
    } else {
      for (const p of points) put(p.x, p.y, p.z, p.h);
    }
    let attempt = 0;
    while (n < this.particleCount && attempt++ < this.particleCount * 30) {
      const x = (Math3.hash(attempt * 3 + 5) - 0.5) * 11.5;
      const z = (Math3.hash(attempt * 7 + 9) - 0.5) * 5.5;
      const y = 0.3 + Math3.hash(attempt * 11 + 2) * 2.6;
      if (y >= TankTerrain.height(x, z) + 0.13) put(x, y, z, Math3.hash(attempt));
    }
    this.device.queue.writeBuffer(this.particleBuffer, 0, data);
    this.device.queue.writeBuffer(this.sprayBuffer, 0, this.zeroSpray);
    this.device.queue.writeBuffer(this.densityAtomicBuffer, 0, this.zeroDensity);
    this.resetBalls(false);
    this.prepareDensity();
  }

  resetBalls(demo = false) {
    const data = new Float32Array(this.maxBalls * 36);
    for (let i = 0; i < this.maxBalls; i++) {
      const group = i % 5;
      const k = Math.floor(i / 5);
      const o = i * 36;
      const x = -3.9 + k * 2.05 + (Math3.hash(i * 17 + 3) - 0.5) * 0.65;
      const z = -1.85 + group * 0.92 + (Math3.hash(i * 29 + 7) - 0.5) * 0.35;
      const y = 4.55 + Math3.hash(i * 13 + 1) * 0.75;
      data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = 0.285;
      data[o + 4] = 0; data[o + 5] = 0; data[o + 6] = 0; data[o + 7] = this.densities[group];
      data[o + 8] = 0; data[o + 9] = 0; data[o + 10] = 0; data[o + 11] = demo ? 0.05 + group * 0.28 + k * 0.05 : 0.12;
      data.set(this.colors[group], o + 12);
      data[o + 16] = 0; data[o + 17] = 0; data[o + 18] = 0; data[o + 19] = 0;
      data[o + 20] = x; data[o + 21] = y; data[o + 22] = z; data[o + 23] = 0.285;
    }
    this.device.queue.writeBuffer(this.ballBuffer, 0, data);
  }

  releaseBalls() {
    this.resetBalls(false);
    const now = this.time;
    const data = new Float32Array(this.maxBalls * 36);
    // Re-upload with spawn times relative to the current simulation time.
    for (let i = 0; i < this.maxBalls; i++) {
      const group = i % 5, k = Math.floor(i / 5), o = i * 36;
      const x = -3.9 + k * 2.05 + (Math3.hash(i * 17 + 3) - 0.5) * 0.65;
      const z = -1.85 + group * 0.92 + (Math3.hash(i * 29 + 7) - 0.5) * 0.35;
      const y = 4.55 + Math3.hash(i * 13 + 1) * 0.75;
      data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = 0.285;
      data[o + 7] = this.densities[group]; data[o + 11] = now + 0.08 + group * 0.04;
      data.set(this.colors[group], o + 12); data[o + 20] = x; data[o + 21] = y; data[o + 22] = z; data[o + 23] = 0.285;
    }
    this.device.queue.writeBuffer(this.ballBuffer, 0, data);
  }

  setDensity(group, value) { this.densities[group] = value; }

  updateWave(dt) {
    if (this.demoWave) {
      const t = this.time;
      if (t < 1.8) this.waveTarget = 0;
      else if (t < 4.2) this.waveTarget = Math3.lerp(0, 0.24, Math3.smoothstep(1.8, 4.2, t));
      else if (t < 7.2) this.waveTarget = Math3.lerp(0.24, 0.62, Math3.smoothstep(4.2, 7.2, t));
      else if (t < 10.2) this.waveTarget = Math3.lerp(0.62, 1.12, Math3.smoothstep(7.2, 10.2, t));
      else if (t < 12.7) this.waveTarget = 1.12;
      else if (t < 14.8) this.waveTarget = Math3.lerp(1.12, 0, Math3.smoothstep(12.7, 14.8, t));
      else this.waveTarget = 0;
    } else {
      this.waveTarget = this.waveEnabled ? this.waveTarget : 0;
      if (!this.waveEnabled) this.waveTarget = 0;
    }
    const rate = this.waveTarget > this.waveAmp ? 2.2 : 1.35;
    this.waveAmp += (this.waveTarget - this.waveAmp) * (1 - Math.exp(-rate * dt));
    if (this.waveAmp < 0.001) this.waveAmp = 0;
    this.phase += Math.PI * 2 * this.frequency * dt;
    this.paddleX = -5.55 + Math.sin(this.phase) * this.waveAmp * 0.50;
    this.paddleVel = Math.cos(this.phase) * this.waveAmp * 0.50 * Math.PI * 2 * this.frequency;
  }

  writeParams() {
    const p = this.params;
    p[0] = this.dt; p[1] = this.time; p[2] = 9.81; p[3] = this.paddleX;
    p[4] = this.paddleVel; p[5] = this.waveAmp; p[6] = this.frequency; p[7] = 0.173;
    p.set([...this.gridMin, 0], 8); p.set([...this.gridMax, 0], 12);
    p.set([this.nx, this.ny, this.nz, this.dx], 16);
    p.set([this.particleCount, this.maxBalls, this.sprayPerBall, this.densityRes[0]], 20);
    this.device.queue.writeBuffer(this.uniformBuffer, 0, p);
  }

  dispatch(encoder, pipe, count, workSize = 64) {
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipe.pipeline); pass.setBindGroup(0, pipe.group);
    pass.dispatchWorkgroups(Math.ceil(count / workSize)); pass.end();
  }

  step(dt = this.dt) {
    this.dt = dt;
    this.updateWave(dt);
    this.writeParams();
    const q = this.device.queue;
    q.writeBuffer(this.gridAtomicBuffer, 0, this.zeroGrid);
    q.writeBuffer(this.surfaceBuffer, 0, this.zeroSurface);
    q.writeBuffer(this.pressureA, 0, this.zeroPressure);
    q.writeBuffer(this.pressureB, 0, this.zeroPressure);
    q.writeBuffer(this.ballForceBuffer, 0, this.zeroForce);
    const e = this.device.createCommandEncoder();
    this.dispatch(e, this.splatPipe, this.particleCount);
    this.dispatch(e, this.surfaceConvertPipe, this.nx * this.nz);
    this.dispatch(e, this.gridInitPipe, this.cells);
    this.dispatch(e, this.divergencePipe, this.cells);
    // Particle-grid PIC/FLIP advection; incompressibility is stabilized by the
    // density-gradient relaxation in PARTICLE_UPDATE rather than an explicit
    // collocated pressure Poisson solve.
    this.dispatch(e, this.projectPipe, this.cells);
    this.dispatch(e, this.particlePipe, this.particleCount);
    this.dispatch(e, this.relaxPipe, this.particleCount);
    this.dispatch(e, this.relaxPipe, this.particleCount);
    this.dispatch(e, this.ballPipe, this.maxBalls);
    this.dispatch(e, this.sprayPipe, this.sprayCount);
    q.submit([e.finish()]);
    this.time += dt;
  }

  prepareDensity() {
    this.writeParams();
    this.device.queue.writeBuffer(this.densityAtomicBuffer, 0, this.zeroDensity);
    const e = this.device.createCommandEncoder();
    this.dispatch(e, this.densitySplatPipe, this.particleCount);
    this.dispatch(e, this.densityConvertPipe, this.densityRes[0] * this.densityRes[1] * this.densityRes[2]);
    this.dispatch(e, this.objectPipe, this.maxBalls);
    const paddle = new Float32Array([
      this.paddleX, 1.78, 0, 1,
      0.075, 0.20, 0.27, 1,
      0.11, 1.52, 2.68, 0,
      0, 0.82, 0.24, 1,
    ]);
    this.device.queue.writeBuffer(this.renderObjectBuffer, this.maxBalls * 64, paddle);
    this.device.queue.submit([e.finish()]);
  }

  setDemo() {
    this.demoWave = true;
    this.waveEnabled = false;
    this.resetBalls(true);
  }

  async readBalls() {
    const staging = this.device.createBuffer({ size: this.maxBalls * 144, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder(); enc.copyBufferToBuffer(this.ballBuffer, 0, staging, 0, staging.size); this.device.queue.submit([enc.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const data = new Float32Array(staging.getMappedRange().slice(0)); staging.unmap(); staging.destroy();
    return data;
  }
}

const WaterShaders = {
  SPLAT: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,paddleX:f32, paddleVel:f32,waveAmp:f32,frequency:f32,seed:f32, gridMin:vec4<f32>,gridMax:vec4<f32>, grid:vec4<f32>, counts:vec4<f32> };
    struct Particle { pos:vec4<f32>, vel:vec4<f32>, info:vec4<f32> };
    struct GridAtomic { mass:array<atomic<u32>,27648>, mx:array<atomic<u32>,27648>, my:array<atomic<u32>,27648>, mz:array<atomic<u32>,27648>, foam:array<atomic<u32>,27648> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read> particles:array<Particle>;
    @group(0) @binding(2) var<storage,read_write> grid:GridAtomic;
    @group(0) @binding(3) var<storage,read_write> surface:array<atomic<u32>,1152>;
    fn idx(c:vec3<i32>)->i32 { return c.x + c.y*48 + c.z*48*24; }
    fn enc(v:f32)->u32 { return bitcast<u32>(i32(v*4096.0)); }
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>) {
      let i=gid.x; if(i>=u32(p.counts.x)){return;}
      let q=particles[i];
      let gc=(q.pos.xyz-p.gridMin.xyz)/p.grid.w;
      let base=vec3<i32>(floor(gc));
      let f=fract(gc);
      let col=clamp(base.xz,vec2<i32>(0),vec2<i32>(47,23));
      if(q.vel.y<1.8 && q.pos.y<4.2){atomicMax(&surface[col.x+col.y*48],bitcast<u32>(q.pos.y));}
      for(var z=0;z<2;z++){for(var y=0;y<2;y++){for(var x=0;x<2;x++){
        let c=base+vec3<i32>(x,y,z);
        if(any(c<vec3<i32>(0))||any(c>=vec3<i32>(48,24,24))){continue;}
        let w=select(1.0-f.x,f.x,x==1)*select(1.0-f.y,f.y,y==1)*select(1.0-f.z,f.z,z==1);
        let k=idx(c);
        atomicAdd(&grid.mass[k],enc(w));
        atomicAdd(&grid.mx[k],enc(w*q.vel.x));
        atomicAdd(&grid.my[k],enc(w*q.vel.y));
        atomicAdd(&grid.mz[k],enc(w*q.vel.z));
        atomicAdd(&grid.foam[k],enc(w*q.pos.w));
      }}}
    }
  `,
  SURFACE_CONVERT: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,paddleX:f32, paddleVel:f32,waveAmp:f32,frequency:f32,seed:f32, gridMin:vec4<f32>,gridMax:vec4<f32>, grid:vec4<f32>, counts:vec4<f32> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read_write> src:array<atomic<u32>,1152>;
    @group(0) @binding(2) var<storage,read_write> dst:array<f32>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i>=u32(p.grid.x)*u32(p.grid.y)){return;}dst[i]=bitcast<f32>(atomicLoad(&src[i]));}
  `,
  GRID_INIT: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,paddleX:f32, paddleVel:f32,waveAmp:f32,frequency:f32,seed:f32, gridMin:vec4<f32>,gridMax:vec4<f32>, grid:vec4<f32>, counts:vec4<f32> };
    struct GridAtomic { mass:array<atomic<u32>,27648>, mx:array<atomic<u32>,27648>, my:array<atomic<u32>,27648>, mz:array<atomic<u32>,27648>, foam:array<atomic<u32>,27648> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read_write> ga:GridAtomic;
    @group(0) @binding(2) var<storage,read_write> old:array<vec4<f32>>;
    @group(0) @binding(3) var<storage,read_write> vel:array<vec4<f32>>;
    fn idx(c:vec3<i32>)->i32 { return c.x + c.y*48 + c.z*48*24; }
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>) {
      let i=gid.x; if(i>=27648u){return;}
      let m=f32(atomicLoad(&ga.mass[i]))/4096.0;
      var v=vec3<f32>(0.0);
      if(m>0.035){ v=vec3<f32>(f32(bitcast<i32>(atomicLoad(&ga.mx[i]))),f32(bitcast<i32>(atomicLoad(&ga.my[i]))),f32(bitcast<i32>(atomicLoad(&ga.mz[i]))))/4096.0/m; }
      let fluid=select(0.0,1.0,m>0.035);
      let c=vec3<i32>(i32(i%48u),i32((i/48u)%24u),i32(i/(48u*24u)));
      let wp=p.gridMin.xyz+(vec3<f32>(c)+0.5)*p.grid.w;
      if(fluid>0.5){
        v.y-=p.gravity*p.dt;
        if(wp.x<p.paddleX+0.32 && wp.x>p.paddleX-0.75 && wp.y<3.45 && abs(wp.z)<2.85){
          v.x=mix(v.x,p.paddleVel,clamp(p.waveAmp*1.7,0.0,0.92));
        }
        v*=0.9992;
      }
      old[i]=vec4<f32>(v,fluid); vel[i]=vec4<f32>(v,fluid);
    }
  `,
  DIVERGENCE: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,paddleX:f32, paddleVel:f32,waveAmp:f32,frequency:f32,seed:f32, gridMin:vec4<f32>,gridMax:vec4<f32>, grid:vec4<f32>, counts:vec4<f32> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read> vel:array<vec4<f32>>;
    @group(0) @binding(2) var<storage,read_write> div:array<f32>;
    fn idx(c:vec3<i32>)->i32 { return c.x + c.y*48 + c.z*48*24; }
    fn cv(c:vec3<i32>,center:vec3<f32>)->vec3<f32> { if(any(c<vec3<i32>(0))||any(c>=vec3<i32>(48,24,24))){return center;} let q=vel[idx(c)]; return select(center,q.xyz,q.w>0.5); }
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>) {
      let i=gid.x; if(i>=27648u){return;} let q=vel[i]; if(q.w<0.5){div[i]=0.0;return;}
      let c=vec3<i32>(i32(i%48u),i32((i/48u)%24u),i32(i/(48u*24u)));
      let xl=cv(c+vec3<i32>(-1,0,0),q.xyz); let xr=cv(c+vec3<i32>(1,0,0),q.xyz);
      let yd=cv(c+vec3<i32>(0,-1,0),q.xyz); let yu=cv(c+vec3<i32>(0,1,0),q.xyz);
      let zb=cv(c+vec3<i32>(0,0,-1),q.xyz); let zf=cv(c+vec3<i32>(0,0,1),q.xyz);
      div[i]=((xr.x-xl.x)+(yu.y-yd.y)+(zf.z-zb.z))/(2.0*p.grid.w);
    }
  `,
  PRESSURE: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,paddleX:f32, paddleVel:f32,waveAmp:f32,frequency:f32,seed:f32, gridMin:vec4<f32>,gridMax:vec4<f32>, grid:vec4<f32>, counts:vec4<f32> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read> vel:array<vec4<f32>>;
    @group(0) @binding(2) var<storage,read> pin:array<f32>;
    @group(0) @binding(3) var<storage,read_write> pout:array<f32>;
    @group(0) @binding(4) var<storage,read> div:array<f32>;
    fn idx(c:vec3<i32>)->i32 { return c.x + c.y*48 + c.z*48*24; }
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>) {
      let i=gid.x; if(i>=27648u){return;} let q=vel[i]; if(q.w<0.5){pout[i]=0.0;return;}
      let c=vec3<i32>(i32(i%48u),i32((i/48u)%24u),i32(i/(48u*24u)));
      var sum=0.0; var n=0.0;
      for(var a=0;a<6;a++){
        var o=vec3<i32>(0); if(a==0){o=vec3<i32>(-1,0,0);} if(a==1){o=vec3<i32>(1,0,0);} if(a==2){o=vec3<i32>(0,-1,0);} if(a==3){o=vec3<i32>(0,1,0);} if(a==4){o=vec3<i32>(0,0,-1);} if(a==5){o=vec3<i32>(0,0,1);}
        let cc=c+o; if(any(cc<vec3<i32>(0))||any(cc>=vec3<i32>(48,24,24))){continue;}
        let k=idx(cc); if(vel[k].w>0.5){sum+=pin[k];n+=1.0;}
      }
      pout[i]=clamp(-(sum-p.grid.w*p.grid.w*div[i]/p.dt)/max(n,1.0),-120.0,120.0);
    }
  `,
  PROJECT: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,paddleX:f32, paddleVel:f32,waveAmp:f32,frequency:f32,seed:f32, gridMin:vec4<f32>,gridMax:vec4<f32>, grid:vec4<f32>, counts:vec4<f32> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read> pressure:array<f32>;
    @group(0) @binding(2) var<storage,read> old:array<vec4<f32>>;
    @group(0) @binding(3) var<storage,read_write> vel:array<vec4<f32>>;
    fn idx(c:vec3<i32>)->i32 { return c.x + c.y*48 + c.z*48*24; }
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>) {
      let i=gid.x; if(i>=27648u){return;} let q=old[i]; if(q.w<0.5){vel[i]=q;return;}
      let c=vec3<i32>(i32(i%48u),i32((i/48u)%24u),i32(i/(48u*48u/2u)));
      let cz=i32(i/(48u*24u)); let cy=i32((i/48u)%24u); let cx=i32(i%48u); let cc=vec3<i32>(cx,cy,cz);
      let pc=pressure[i];
      let xl=select(pc,pressure[idx(cc+vec3<i32>(-1,0,0))],cx>0 && old[idx(cc+vec3<i32>(-1,0,0))].w>0.5);
      let xr=select(pc,pressure[idx(cc+vec3<i32>(1,0,0))],cx<47 && old[idx(cc+vec3<i32>(1,0,0))].w>0.5);
      let yd=select(pc,pressure[idx(cc+vec3<i32>(0,-1,0))],cy>0 && old[idx(cc+vec3<i32>(0,-1,0))].w>0.5);
      let yu=select(pc,pressure[idx(cc+vec3<i32>(0,1,0))],cy<23 && old[idx(cc+vec3<i32>(0,1,0))].w>0.5);
      let zb=select(pc,pressure[idx(cc+vec3<i32>(0,0,-1))],cz>0 && old[idx(cc+vec3<i32>(0,0,-1))].w>0.5);
      let zf=select(pc,pressure[idx(cc+vec3<i32>(0,0,1))],cz<23 && old[idx(cc+vec3<i32>(0,0,1))].w>0.5);
      var v=q.xyz-p.dt*vec3<f32>((xr-xl)/(2.0*p.grid.w),(yu-yd)/(2.0*p.grid.w),(zf-zb)/(2.0*p.grid.w));
      let sp=length(v);if(sp>6.0){v*=6.0/sp;}
      if(cx==0||cx==47){v.x=0.0;} if(cy==0){v.y=max(v.y,0.0);} if(cz==0||cz==23){v.z=0.0;}
      vel[i]=vec4<f32>(v,1.0);
    }
  `,
  PARTICLE_UPDATE: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,paddleX:f32, paddleVel:f32,waveAmp:f32,frequency:f32,seed:f32, gridMin:vec4<f32>,gridMax:vec4<f32>, grid:vec4<f32>, counts:vec4<f32> };
    struct Particle { pos:vec4<f32>, vel:vec4<f32>, info:vec4<f32> };
    struct Ball { center:vec4<f32>, vel:vec4<f32>, state:vec4<f32>, color:vec4<f32>, angular:vec4<f32>, prev:vec4<f32>, pad0:vec4<f32>, pad1:vec4<f32>, pad2:vec4<f32> };
    struct GridAtomic { mass:array<atomic<u32>,27648>, mx:array<atomic<u32>,27648>, my:array<atomic<u32>,27648>, mz:array<atomic<u32>,27648>, foam:array<atomic<u32>,27648> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read_write> particles:array<Particle>;
    @group(0) @binding(2) var<storage,read> old:array<vec4<f32>>;
    @group(0) @binding(3) var<storage,read> vel:array<vec4<f32>>;
    @group(0) @binding(4) var<storage,read_write> surface:array<atomic<u32>,1152>;
    @group(0) @binding(5) var<storage,read> balls:array<Ball>;
    @group(0) @binding(6) var<storage,read_write> force:array<atomic<i32>,80>;
    @group(0) @binding(7) var<storage,read_write> densityGrid:GridAtomic;
    fn idx(c:vec3<i32>)->i32 { return c.x + c.y*48 + c.z*48*24; }
    fn cellMass(c:vec3<i32>)->f32 {
      if(any(c<vec3<i32>(0))||any(c>=vec3<i32>(48,24,24))){return 0.0;}
      return f32(atomicLoad(&densityGrid.mass[idx(c)]))/4096.0;
    }
    fn cellPressure(c:vec3<i32>)->f32 {
      if(any(c<vec3<i32>(0))||any(c>=vec3<i32>(48,24,24))){return 0.0;}
      return max(f32(atomicLoad(&densityGrid.mass[idx(c)]))/4096.0-1.05,0.0);
    }
    fn densityGrad(pos:vec3<f32>)->vec3<f32> {
      let c=vec3<i32>(floor((pos-p.gridMin.xyz)/p.grid.w-0.5));
      let e=p.grid.w;
      return vec3<f32>(cellPressure(c+vec3<i32>(1,0,0))-cellPressure(c-vec3<i32>(1,0,0)),cellPressure(c+vec3<i32>(0,1,0))-cellPressure(c-vec3<i32>(0,1,0)),cellPressure(c+vec3<i32>(0,0,1))-cellPressure(c-vec3<i32>(0,0,1)))/(2.0*e);
    }
    fn sampleGrid(pos:vec3<f32>, src:ptr<storage,array<vec4<f32>>,read>)->vec4<f32> {
      let gc=(pos-p.gridMin.xyz)/p.grid.w-0.5;
      let base=vec3<i32>(floor(gc)); let f=fract(gc); var out=vec4<f32>(0.0);
      for(var z=0;z<2;z++){for(var y=0;y<2;y++){for(var x=0;x<2;x++){
        let c=base+vec3<i32>(x,y,z); if(any(c<vec3<i32>(0))||any(c>=vec3<i32>(48,24,24))){continue;}
        let w=select(1.0-f.x,f.x,x==1)*select(1.0-f.y,f.y,y==1)*select(1.0-f.z,f.z,z==1);
        out+=src[idx(c)]*w;
      }}}
      return out;
    }
    fn height(pos:vec3<f32>)->f32 {
      let c=clamp(vec2<i32>(floor((pos.xz-p.gridMin.xz)/p.grid.w)),vec2<i32>(0),vec2<i32>(47,23));
      let h=bitcast<f32>(atomicLoad(&surface[c.x+c.y*48])); return select(3.05,h,h>0.1);
    }
    fn terrain(x:f32,z:f32)->f32 {
      let ramp=0.86*smoothstep(1.55,4.65,x)*(0.78+0.22*cos(z*0.86));
      let mound=0.24*exp(-((x+1.9)*(x+1.9)/2.2+(z+1.35)*(z+1.35)/1.35));
      return 0.10+ramp+mound;
    }
    fn hash(f:f32)->f32 { return fract(sin(f*12.9898)*43758.5453); }
    fn addForce(i:u32,v:vec3<f32>) { atomicAdd(&force[i*4u],i32(v.x*4096.0)); atomicAdd(&force[i*4u+1u],i32(v.y*4096.0)); atomicAdd(&force[i*4u+2u],i32(v.z*4096.0)); }
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>) {
      let i=gid.x; if(i>=u32(p.counts.x)){return;}
      var q=particles[i]; let go=sampleGrid(q.pos.xyz,&old); let gn=sampleGrid(q.pos.xyz,&vel);
      var v=q.vel.xyz;
      if(go.w>0.2){ v+=0.98*(gn.xyz-go.xyz)+0.02*gn.xyz; } else { v.y-=p.gravity*p.dt; }
      let dg=densityGrad(q.pos.xyz);let dgl=length(dg);
      if(dgl>0.0001){let dn=dg/dgl;v-=dn*min(dgl,5.0)*2.0*p.dt;let vn=dot(v,dn);if(vn>0.0){v-=dn*vn*0.88;}}
      v*=0.997;
      let sp=length(v); if(sp>6.0){v*=6.0/sp;}
      var pos=q.pos.xyz+v*p.dt;
      let dg2=densityGrad(pos);let dg2l=length(dg2);
      if(dg2l>0.0001){pos-=dg2/dg2l*min(dg2l,4.0)*0.032;}
      for(var bi=0u;bi<u32(p.counts.y);bi++){
        let b=balls[bi]; if(p.time<b.state.w){continue;}
        let d=pos-b.center.xyz; let len=length(d); let rr=b.center.w+0.105;
        if(len<rr && len>0.0001){
          let n=d/len; pos+=n*(rr-len);
          let rel=v-b.vel.xyz; let vn=dot(rel,n);
          if(vn<0.0){v-=n*vn*0.34;}
          v+=b.vel.xyz*0.06;
          q.pos.w=max(q.pos.w,0.82);
          addForce(bi,-n*max(vn,0.0)*0.018);
        }
      }
      if(pos.x<-5.88){pos.x=-5.88;v.x=max(v.x,0.0)*0.25;}
      if(pos.x>5.88){pos.x=5.88;v.x=min(v.x,0.0)*0.25;}
      if(pos.z<-2.88){pos.z=-2.88;v.z=max(v.z,0.0)*0.25;}
      if(pos.z>2.88){pos.z=2.88;v.z=min(v.z,0.0)*0.25;}
      let floorY=terrain(pos.x,pos.z)+0.075;
      if(pos.y<floorY){pos.y=floorY;v.y=max(v.y,0.0)*0.18;v.xz*=0.93;}
      if(pos.x<p.paddleX+0.13 && pos.x>p.paddleX-0.30 && pos.y<3.42){pos.x=p.paddleX+0.13;v.x=max(v.x,p.paddleVel);q.pos.w=max(q.pos.w,p.waveAmp*0.55);}
      let h=height(pos); let sf=smoothstep(h-0.75,h+0.05,pos.y);
      let foamTarget=clamp((length(v)-1.15)*0.23,0.0,1.0)*sf;
      q.pos.w=max(q.pos.w*0.986,foamTarget);
      q.pos=vec4<f32>(pos,q.pos.w); q.vel=vec4<f32>(v,1.0); particles[i]=q;
    }
  `,
  RELAX: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,paddleX:f32, paddleVel:f32,waveAmp:f32,frequency:f32,seed:f32, gridMin:vec4<f32>,gridMax:vec4<f32>, grid:vec4<f32>, counts:vec4<f32> };
    struct Particle { pos:vec4<f32>, vel:vec4<f32>, info:vec4<f32> };
    struct GridAtomic { mass:array<atomic<u32>,27648>, mx:array<atomic<u32>,27648>, my:array<atomic<u32>,27648>, mz:array<atomic<u32>,27648>, foam:array<atomic<u32>,27648> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read_write> particles:array<Particle>;
    @group(0) @binding(2) var<storage,read_write> densityGrid:GridAtomic;
    fn idx(c:vec3<i32>)->i32{return c.x+c.y*48+c.z*48*24;}
    fn cellPressure(c:vec3<i32>)->f32{if(any(c<vec3<i32>(0))||any(c>=vec3<i32>(48,24,24))){return 0.0;}return max(f32(atomicLoad(&densityGrid.mass[idx(c)]))/4096.0-1.05,0.0);}
    fn densityGrad(pos:vec3<f32>)->vec3<f32>{let c=vec3<i32>(floor((pos-p.gridMin.xyz)/p.grid.w-0.5));let e=p.grid.w;return vec3<f32>(cellPressure(c+vec3<i32>(1,0,0))-cellPressure(c-vec3<i32>(1,0,0)),cellPressure(c+vec3<i32>(0,1,0))-cellPressure(c-vec3<i32>(0,1,0)),cellPressure(c+vec3<i32>(0,0,1))-cellPressure(c-vec3<i32>(0,0,1)))/(2.0*e);}
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i>=u32(p.counts.x)){return;}var q=particles[i];let dg=densityGrad(q.pos.xyz);let l=length(dg);if(l>0.0001){let n=dg/l;let amount=min(l,4.0);q.pos.xyz-=n*amount*0.018;let vn=dot(q.vel.xyz,n);if(vn>0.0){q.vel.xyz-=n*vn*0.24;}}q.pos.x=clamp(q.pos.x,-5.88,5.88);q.pos.z=clamp(q.pos.z,-2.88,2.88);let ramp=0.86*smoothstep(1.55,4.65,q.pos.x)*(0.78+0.22*cos(q.pos.z*0.86));let mound=0.24*exp(-((q.pos.x+1.9)*(q.pos.x+1.9)/2.2+(q.pos.z+1.35)*(q.pos.z+1.35)/1.35));q.pos.y=max(q.pos.y,0.175+ramp+mound);particles[i]=q;}
  `,
  BALL_UPDATE: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,paddleX:f32, paddleVel:f32,waveAmp:f32,frequency:f32,seed:f32, gridMin:vec4<f32>,gridMax:vec4<f32>, grid:vec4<f32>, counts:vec4<f32> };
    struct Particle { pos:vec4<f32>, vel:vec4<f32>, info:vec4<f32> };
    struct Ball { center:vec4<f32>, vel:vec4<f32>, state:vec4<f32>, color:vec4<f32>, angular:vec4<f32>, prev:vec4<f32>, pad0:vec4<f32>, pad1:vec4<f32>, pad2:vec4<f32> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read_write> balls:array<Ball>;
    @group(0) @binding(2) var<storage,read_write> surface:array<atomic<u32>,1152>;
    @group(0) @binding(3) var<storage,read> gridVel:array<vec4<f32>>;
    @group(0) @binding(4) var<storage,read_write> force:array<atomic<i32>,80>;
    @group(0) @binding(5) var<storage,read_write> spray:array<Particle>;
    fn idx(c:vec3<i32>)->i32 { return c.x + c.y*48 + c.z*48*24; }
    fn sampleGrid(pos:vec3<f32>)->vec3<f32> {
      let gc=(pos-p.gridMin.xyz)/p.grid.w-0.5; let base=vec3<i32>(floor(gc)); let f=fract(gc); var out=vec3<f32>(0.0);
      for(var z=0;z<2;z++){for(var y=0;y<2;y++){for(var x=0;x<2;x++){
        let c=base+vec3<i32>(x,y,z); if(any(c<vec3<i32>(0))||any(c>=vec3<i32>(48,24,24))){continue;}
        let w=select(1.0-f.x,f.x,x==1)*select(1.0-f.y,f.y,y==1)*select(1.0-f.z,f.z,z==1);
        out+=gridVel[idx(c)].xyz*w;
      }}}
      return out;
    }
    fn height(pos:vec3<f32>)->f32 {
      let c=clamp(vec2<i32>(floor((pos.xz-p.gridMin.xz)/p.grid.w)),vec2<i32>(0),vec2<i32>(47,23));
      let h=bitcast<f32>(atomicLoad(&surface[c.x+c.y*48])); return select(3.05,h,h>0.1);
    }
    fn terrain(x:f32,z:f32)->f32 {
      let ramp=0.86*smoothstep(1.55,4.65,x)*(0.78+0.22*cos(z*0.86));
      let mound=0.24*exp(-((x+1.9)*(x+1.9)/2.2+(z+1.35)*(z+1.35)/1.35));
      return 0.10+ramp+mound;
    }
    fn hash(f:f32)->f32 { return fract(sin(f*12.9898)*43758.5453); }
    fn spawn(bi:u32, b:Ball, speed:f32, h:f32) {
      let base=bi*u32(p.counts.z); let cursor=u32(b.state.z);
      for(var k=0u;k<58u;k++){
        let n=cursor+k; let slot=base+(n%u32(p.counts.z)); let a=hash(f32(n)*1.71+f32(bi)*37.0)*6.2831853;
        let rad=b.center.w+0.02+hash(f32(n)*2.31)*0.10;
        let outward=0.55+speed*0.16+hash(f32(n)*3.17)*0.8;
        var pos=b.center.xyz+vec3<f32>(cos(a)*rad,0.05,sin(a)*rad); pos.y=h+0.03;
        var vel=vec3<f32>(cos(a)*outward,1.0+speed*0.24+hash(f32(n)*4.7)*1.2,sin(a)*outward);
        let life=0.72+hash(f32(n)*5.3)*0.85;
        spray[slot]=Particle(vec4<f32>(pos,0.025+hash(f32(n)*6.1)*0.055),vec4<f32>(vel,life),vec4<f32>(0.0,hash(f32(n)),0.0,1.0));
      }
    }
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>) {
      let i=gid.x; if(i>=u32(p.counts.y)){return;} var b=balls[i];
      if(p.time<b.state.w){b.vel=vec4<f32>(0.0,0.0,0.0,b.vel.w);balls[i]=b;return;}
      let oldCenter=b.center.xyz; let h=height(oldCenter); let fluid=sampleGrid(oldCenter);
      let sub=clamp((h-(oldCenter.y-b.center.w))/(2.0*b.center.w),0.0,1.0);
      var vel=b.vel.xyz;
      vel.y-=p.gravity*p.dt;
      vel.y+=p.gravity*sub/max(b.vel.w,0.15)*p.dt;
      let drag=(fluid-vel)*sub*(3.6/(b.vel.w+0.45));
      vel+=drag*p.dt;
      let force=vec3<f32>(f32(atomicLoad(&force[i*4u])),f32(atomicLoad(&force[i*4u+1u])),f32(atomicLoad(&force[i*4u+2u])))/4096.0;
      vel+=force*0.075;
      var pos=oldCenter+vel*p.dt;
      let crossed=(b.prev.y-b.center.w>h && oldCenter.y-b.center.w<=h && vel.y<0.0);
      if(crossed && speedOk(vel.y)){
        let impact=max(-vel.y,0.8); spawn(i,b,impact,h); b.state.y+=1.0;
      }
      if(pos.x<-5.88+b.center.w){pos.x=-5.88+b.center.w;vel.x=abs(vel.x)*0.48;}
      if(pos.x>5.88-b.center.w){pos.x=5.88-b.center.w;vel.x=-abs(vel.x)*0.48;}
      if(pos.z<-2.88+b.center.w){pos.z=-2.88+b.center.w;vel.z=abs(vel.z)*0.48;}
      if(pos.z>2.88-b.center.w){pos.z=2.88-b.center.w;vel.z=-abs(vel.z)*0.48;}
      let floorY=terrain(pos.x,pos.z)+b.center.w;
      if(pos.y<floorY){pos.y=floorY;vel.y=abs(vel.y)*0.32;vel.xz*=0.94;b.angular.x+=vel.z*p.dt*5.0;b.angular.z-=vel.x*p.dt*5.0;}
      for(var j=0u;j<u32(p.counts.y);j++){
        if(j==i){continue;} let o=balls[j]; if(p.time<o.state.w){continue;}
        let d=pos-o.center.xyz; let len=length(d); let rr=b.center.w+o.center.w;
        if(len<rr && len>0.0001){
          let n=d/len; let overlap=rr-len; let wi=1.0/max(b.vel.w,0.2); let wj=1.0/max(o.vel.w,0.2);
          pos+=n*overlap*wi/(wi+wj); let rv=vel-o.vel.xyz; let vn=dot(rv,n);
          if(vn<0.0){let imp=-(1.42)*vn/(wi+wj);vel+=n*imp*wi;b.angular+=vec4<f32>(cross(n,rv)*0.12,0.0);}
        }
      }
      b.prev=vec4<f32>(oldCenter,b.center.w); b.center=vec4<f32>(pos,b.center.w); b.vel=vec4<f32>(vel,b.vel.w); b.state.x=sub;
      if(sub>0.15 && hash(f32(i)*91.7+floor(p.time*12.0)*3.1)<0.16){
        let base=i*u32(p.counts.z); let slot=base+((u32(b.state.z)+137u)%u32(p.counts.z));
        let a=hash(f32(i)*17.0+p.time)*6.2831853;
        let bp=pos+vec3<f32>(cos(a)*b.center.w*0.7,-b.center.w*0.4,sin(a)*b.center.w*0.7);
        spray[slot]=Particle(vec4<f32>(bp,0.018+hash(p.time+f32(i))*0.025),vec4<f32>(0.08*cos(a),0.32+hash(p.time*2.0+f32(i))*0.25,0.08*sin(a),2.2),vec4<f32>(1.0,hash(p.time+f32(i)),0.0,1.0));
      }
      b.state.z=f32((u32(b.state.z)+58u)%u32(p.counts.z)); balls[i]=b;
    }
    fn speedOk(v:f32)->bool { return v < -0.15; }
  `,
  SPRAY_UPDATE: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,paddleX:f32, paddleVel:f32,waveAmp:f32,frequency:f32,seed:f32, gridMin:vec4<f32>,gridMax:vec4<f32>, grid:vec4<f32>, counts:vec4<f32> };
    struct Particle { pos:vec4<f32>, vel:vec4<f32>, info:vec4<f32> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read_write> spray:array<Particle>;
    @group(0) @binding(2) var<storage,read_write> surface:array<atomic<u32>,1152>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>) {
      let i=gid.x; if(i>=u32(p.counts.x)*u32(p.counts.z)){return;} var q=spray[i]; if(q.vel.w<=0.0){return;}
      var pos=q.pos.xyz; var vel=q.vel.xyz; var life=q.vel.w;
      let c=clamp(vec2<i32>(floor((pos.xz-p.gridMin.xz)/p.grid.w)),vec2<i32>(0),vec2<i32>(47,23));
      let sh=bitcast<f32>(atomicLoad(&surface[c.x+c.y*48])); let h=select(3.05,sh,sh>0.1);
      if(q.info.x<0.5){
        vel.y-=p.gravity*p.dt; pos+=vel*p.dt; life-=p.dt;
        if(pos.y<h+0.01 && vel.y<0.0){life=0.0;}
      }else{
        vel.y+=0.55*p.dt; vel.x+=sin(p.time*5.0+f32(i))*0.035*p.dt; pos+=vel*p.dt; life-=p.dt*0.55;
        if(pos.y>h+0.06){life=0.0;}
      }
      if(pos.x<-5.95||pos.x>5.95||pos.z<-2.95||pos.z>2.95){life=0.0;}
      q.pos=vec4<f32>(pos,q.pos.w); q.vel=vec4<f32>(vel,max(life,0.0)); spray[i]=q;
    }
  `,
  DENSITY_SPLAT: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,paddleX:f32, paddleVel:f32,waveAmp:f32,frequency:f32,seed:f32, gridMin:vec4<f32>,gridMax:vec4<f32>, grid:vec4<f32>, counts:vec4<f32> };
    struct Particle { pos:vec4<f32>, vel:vec4<f32>, info:vec4<f32> };
    struct DensityAtomic { r:array<atomic<u32>,294912>,g:array<atomic<u32>,294912>,b:array<atomic<u32>,294912>,a:array<atomic<u32>,294912> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read> particles:array<Particle>;
    @group(0) @binding(2) var<storage,read_write> dens:DensityAtomic;
    fn idx(c:vec3<i32>)->i32{return c.x+c.y*96+c.z*96*64;}
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){
      let i=gid.x;if(i>=u32(p.counts.x)){return;}let q=particles[i];
      let res=vec3<f32>(96.0,64.0,48.0);let uvw=(q.pos.xyz-p.gridMin.xyz)/(p.gridMax.xyz-p.gridMin.xyz);
      let gc=uvw*res-0.5;let base=vec3<i32>(floor(gc));let f=fract(gc);
      for(var z=-2;z<=2;z++){for(var y=-2;y<=2;y++){for(var x=-2;x<=2;x++){
        let c=base+vec3<i32>(x,y,z);if(any(c<vec3<i32>(0))||any(c>=vec3<i32>(96,64,48))){continue;}
        let off=vec3<f32>(f32(x),f32(y),f32(z));let w=exp(-dot(off,off)/3.0)/26.0;let k=idx(c);
        atomicAdd(&dens.r[k],u32(w*4096.0));atomicAdd(&dens.g[k],u32(q.pos.w*w*4096.0));
      }}}
    }
  `,
  DENSITY_CONVERT: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,paddleX:f32, paddleVel:f32,waveAmp:f32,frequency:f32,seed:f32, gridMin:vec4<f32>,gridMax:vec4<f32>, grid:vec4<f32>, counts:vec4<f32> };
    struct DensityAtomic { r:array<atomic<u32>,294912>,g:array<atomic<u32>,294912>,b:array<atomic<u32>,294912>,a:array<atomic<u32>,294912> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read_write> dens:DensityAtomic;
    @group(0) @binding(2) var outTex:texture_storage_3d<rgba16float,write>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){
      if(p.dt<0.0){return;}let i=gid.x;if(i>=294912u){return;}let x=i32(i%96u);let y=i32((i/96u)%64u);let z=i32(i/(96u*64u));
      var sum=vec2<f32>(0.0);var wsum=0.0;
      for(var dz=-2;dz<=2;dz++){for(var dy=-2;dy<=2;dy++){for(var dx=-2;dx<=2;dx++){
        let c=vec3<i32>(x+dx,y+dy,z+dz);if(any(c<vec3<i32>(0))||any(c>=vec3<i32>(96,64,48))){continue;}
        let k=c.x+c.y*96+c.z*96*64;let d2=f32(dx*dx+dy*dy+dz*dz);let w=exp(-d2/5.0);
        sum+=vec2<f32>(f32(atomicLoad(&dens.r[k])),f32(atomicLoad(&dens.g[k])))*w;wsum+=w;
      }}}
      let v=vec4<f32>(sum.x/max(wsum,1.0)/4096.0,sum.y/max(wsum,1.0)/4096.0,0.0,0.0);
      textureStore(outTex,vec3<i32>(x,y,z),v);
    }
  `,
  PREPARE_OBJECTS: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,paddleX:f32, paddleVel:f32,waveAmp:f32,frequency:f32,seed:f32, gridMin:vec4<f32>,gridMax:vec4<f32>, grid:vec4<f32>, counts:vec4<f32> };
    struct Ball { center:vec4<f32>, vel:vec4<f32>, state:vec4<f32>, color:vec4<f32>, angular:vec4<f32>, prev:vec4<f32>, pad0:vec4<f32>, pad1:vec4<f32>, pad2:vec4<f32> };
    struct Object { center:vec4<f32>,color:vec4<f32>,params:vec4<f32>,state:vec4<f32> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read> balls:array<Ball>;
    @group(0) @binding(2) var<storage,read_write> objects:array<Object>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){
      let i=gid.x;if(i>=u32(p.counts.y)){return;}let b=balls[i];
      objects[i]=Object(b.center,b.color,vec4<f32>(1.0,1.0,1.0,0.0),vec4<f32>(b.state.w,0.72,0.20,select(0.0,1.0,p.time>=b.state.w)));
    }
  `,
};
