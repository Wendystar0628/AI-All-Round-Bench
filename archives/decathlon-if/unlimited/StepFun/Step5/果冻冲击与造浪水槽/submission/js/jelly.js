'use strict';

class JellySim {
  constructor(device) {
    this.device = device;
    this.dt = 1 / 180;
    this.time = 0;
    this.softness = 0.58;
    this.toughness = 0.58;
    this.breakStrain = 0.25 + this.toughness * 1.20;
    this.iterations = 4;
    this.maxBalls = 4;
    this.gridMin = [-8, -0.15, -5];
    this.gridMax = [8, 5.2, 5];
    this.densityRes = [112, 56, 72];
    this.densityThreshold = 0.19;
    this.specs = [
      { center: [-1.7, 0, 0], size: [4.2, 2.5, 3.3], seg: [9, 7, 8], group: 0, soft: 1.0, tough: 1.0 },
      { center: [3.0, 0, -1.25], size: [2.25, 1.45, 2.05], seg: [6, 5, 5], group: 1, soft: 0.38, tough: 1.85 },
      { center: [3.7, 0, 1.55], size: [1.8, 1.15, 1.6], seg: [5, 4, 4], group: 2, soft: 0.62, tough: 1.35 },
    ];
    this.params = new Float32Array(20);
    this.buildTopology();
    this.createBuffers();
    this.createPipelines();
    this.reset();
  }

  buildTopology() {
    const nodes = [], tetTemp = [];
    const addJelly = (spec) => {
      const [cx, cy, cz] = spec.center, [sx, sy, sz] = spec.size, [nx, ny, nz] = spec.seg;
      const start = nodes.length;
      for (let iz = 0; iz < nz; iz++) for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
        nodes.push({
          p: [cx + (ix / (nx - 1) - 0.5) * sx, 0.045 + iy / (ny - 1) * sy, cz + (iz / (nz - 1) - 0.5) * sz],
          group: spec.group,
          boundary: ix === 0 || iy === 0 || iz === 0 || ix === nx - 1 || iy === ny - 1 || iz === nz - 1,
        });
      }
      const id = (x, y, z) => start + x + y * nx + z * nx * ny;
      const patterns = [
        [0,1,3,7],[0,3,2,7],[0,2,6,7],[0,6,4,7],[0,4,5,7],[0,5,1,7],
      ];
      for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
        const c = [id(x,y,z),id(x+1,y,z),id(x,y+1,z),id(x+1,y+1,z),id(x,y,z+1),id(x+1,y,z+1),id(x,y+1,z+1),id(x+1,y+1,z+1)];
        for (const pat of patterns) tetTemp.push({ v: pat.map(i => c[i]), group: spec.group });
      }
    };
    this.specs.forEach(addJelly);
    this.nodeCount = nodes.length;
    this.initialNodes = new Float32Array(this.nodeCount * 8);
    this.initialPrev = new Float32Array(this.nodeCount * 4);
    nodes.forEach((n, i) => { this.initialNodes.set([...n.p, n.group, 0, 0, 0, n.boundary ? 1 : 0], i * 8); this.initialPrev.set([...n.p, n.group], i * 4); });

    const edges = [], edgeMap = new Map();
    const getEdge = (a, b) => {
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      if (edgeMap.has(key)) return edgeMap.get(key);
      const id = edges.length; edgeMap.set(key, id); edges.push({ a: Math.min(a,b), b: Math.max(a,b) }); return id;
    };
    const tets = [], tetRest = [];
    for (const t of tetTemp) {
      const ps = t.v.map(i => nodes[i].p);
      const vol = Math3.dot(Math3.sub(ps[1], ps[0]), Math3.cross(Math3.sub(ps[2], ps[0]), Math3.sub(ps[3], ps[0]))) / 6;
      const eids = [[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]].map(([a,b]) => getEdge(t.v[a], t.v[b]));
      tets.push({ v: t.v, group: t.group, vol, eids });
      tetRest.push(...ps[0],0, ...ps[1],0, ...ps[2],0, ...ps[3],0);
    }
    this.edgeCount = edges.length; this.tetCount = tets.length;
    this.initialEdges = new Float32Array(this.edgeCount * 8);
    edges.forEach((e, i) => {
      const rest = Math3.length(Math3.sub(nodes[e.b].p, nodes[e.a].p));
      const u = new Uint32Array(this.initialEdges.buffer, i * 32, 8);
      u[0] = e.a; u[1] = e.b; this.initialEdges[i * 8 + 2] = rest; this.initialEdges[i * 8 + 3] = 0;
      u[4] = 1; u[5] = nodes[e.a].group; u[6] = 0; u[7] = 0;
    });
    this.initialTets = new Float32Array(this.tetCount * 16);
    tets.forEach((t, i) => {
      const u = new Uint32Array(this.initialTets.buffer, i * 64, 16);
      t.v.forEach((v, j) => u[j] = v);
      this.initialTets[i * 16 + 4] = t.vol; u[5] = 1; u[6] = t.group; this.initialTets[i * 16 + 7] = 0;
      t.eids.forEach((e, j) => u[8 + j] = e); u[14] = 0; u[15] = 0;
    });
    this.initialTetRest = new Float32Array(tetRest);
    this.buildSurfaceFaces(tets);
  }

  buildSurfaceFaces(tets) {
    const map = new Map();
    const records = [];
    const faceCorners = [[1,2,3],[0,3,2],[0,1,3],[0,2,1]];
    const bounds = [0,1,2].map(() => [0,1,2].map(() => [1e9,-1e9]));
    for (let i = 0; i < this.nodeCount; i++) {
      const g = this.initialNodes[i * 8 + 3];
      for (let k = 0; k < 3; k++) {
        const v = this.initialNodes[i * 8 + k];
        bounds[g][k][0] = Math.min(bounds[g][k][0], v); bounds[g][k][1] = Math.max(bounds[g][k][1], v);
      }
    }
    for (let ti = 0; ti < tets.length; ti++) {
      const t = tets[ti];
      for (let f = 0; f < 4; f++) {
        const ids = faceCorners[f].map(k => t.v[k]);
        const key = [...ids].sort((a,b) => a-b).join(',');
        let external = false;
        for (let axis = 0; axis < 3 && !external; axis++) {
          const vals = ids.map(id => this.initialNodes[id * 8 + axis]);
          const b = bounds[t.group][axis];
          if (vals.every(v => Math.abs(v - b[0]) < 1e-4) || vals.every(v => Math.abs(v - b[1]) < 1e-4)) external = true;
        }
        const rec = { ids, tet: ti, neighbor: 0xffffffff, group: t.group, external };
        const list = map.get(key);
        if (list) {
          for (const other of list) {
            other.neighbor = ti;
            rec.neighbor = other.tet;
          }
          list.push(rec);
        } else map.set(key, [rec]);
        records.push(rec);
      }
    }
    this.surfaceFaceCount = records.length;
    this.initialSurfaceFaces = new Uint32Array(records.length * 8);
    records.forEach((r, i) => {
      const o = i * 8;
      this.initialSurfaceFaces.set([r.ids[0], r.ids[1], r.ids[2], r.tet, r.neighbor, r.group, r.external ? 1 : 0, 0], o);
    });
  }

  createBuffers() {
    const d = this.device;
    const storage = (size, extra = 0) => d.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | extra });
    this.uniformBuffer = d.createBuffer({ size: this.params.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.nodeBuffer = storage(this.nodeCount * 32, GPUBufferUsage.COPY_SRC);
    this.prevBuffer = storage(this.nodeCount * 16, GPUBufferUsage.COPY_SRC);
    this.edgeBuffer = storage(this.edgeCount * 32, GPUBufferUsage.COPY_SRC);
    this.tetBuffer = storage(this.tetCount * 64, GPUBufferUsage.COPY_SRC);
    this.tetRestBuffer = storage(this.tetCount * 64);
    this.surfaceFaceBuffer = storage(this.surfaceFaceCount * 32, GPUBufferUsage.COPY_SRC);
    this.correctionAtomic = storage(this.nodeCount * 16);
    this.ballBuffer = storage(this.maxBalls * 144, GPUBufferUsage.COPY_SRC);
    this.ballCorrection = storage(this.maxBalls * 16);
    this.renderObjectBuffer = storage(this.maxBalls * 64);
    this.renderObjectCount = this.maxBalls;
    this.sprayBuffer = null; this.sprayCount = 0;
    const texels = this.densityRes[0] * this.densityRes[1] * this.densityRes[2];
    this.densityAtomicBuffer = storage(texels * 16, GPUBufferUsage.COPY_SRC);
    this.densityTexture = d.createTexture({ size: this.densityRes, dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
    this.densityView = this.densityTexture.createView({ dimension: '3d' });
    this.zeroCorrection = new ArrayBuffer(this.nodeCount * 16);
    this.zeroBallCorrection = new ArrayBuffer(this.maxBalls * 16);
    this.zeroDensity = new ArrayBuffer(texels * 16);
  }

  createPipelines() {
    const d = this.device;
    const make = (code, entry, bindings) => {
      const module = d.createShaderModule({ code });
      const pipeline = d.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: entry } });
      const group = d.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: bindings.map((resource, i) => ({ binding: i, resource })) });
      return { pipeline, group };
    };
    const u = { buffer: this.uniformBuffer }, b = (buf) => ({ buffer: buf });
    this.predictPipe = make(JellyShaders.PREDICT, 'main', [u, b(this.nodeBuffer), b(this.prevBuffer)]);
    this.fracturePipe = make(JellyShaders.FRACTURE, 'main', [u, b(this.nodeBuffer), b(this.tetBuffer), b(this.tetRestBuffer), b(this.edgeBuffer)]);
    this.resetPipe = make(JellyShaders.RESET, 'main', [u, b(this.edgeBuffer), b(this.tetBuffer)]);
    this.clearPipe = make(JellyShaders.CLEAR, 'main', [u, b(this.correctionAtomic)]);
    this.solvePipe = make(JellyShaders.SOLVE, 'main', [u, b(this.nodeBuffer), b(this.edgeBuffer), b(this.tetBuffer), b(this.correctionAtomic)]);
    this.collidePipe = make(JellyShaders.COLLIDE, 'main', [u, b(this.nodeBuffer), b(this.ballBuffer), b(this.ballCorrection)]);
    this.applyPipe = make(JellyShaders.APPLY, 'main', [u, b(this.nodeBuffer), b(this.correctionAtomic)]);
    this.integratePipe = make(JellyShaders.INTEGRATE, 'main', [u, b(this.nodeBuffer), b(this.prevBuffer)]);
    this.ballPipe = make(JellyShaders.BALL_UPDATE, 'main', [u, b(this.ballBuffer), b(this.ballCorrection), b(this.nodeBuffer)]);
    this.densitySplatPipe = make(JellyShaders.DENSITY_SPLAT, 'main', [u, b(this.nodeBuffer), b(this.densityAtomicBuffer)]);
    this.densityConvertPipe = make(JellyShaders.DENSITY_CONVERT, 'main', [u, b(this.densityAtomicBuffer), this.densityView]);
    this.objectPipe = make(JellyShaders.PREPARE_OBJECTS, 'main', [u, b(this.ballBuffer), b(this.renderObjectBuffer)]);
  }

  writeParams(iteration = 0) {
    const p = this.params;
    p[0] = this.dt; p[1] = this.time; p[2] = 9.81; p[3] = this.softness;
    p[4] = this.toughness; p[5] = this.breakStrain; p[6] = this.nodeCount; p[7] = this.maxBalls;
    p.set([this.nodeCount, this.edgeCount, this.tetCount, iteration], 8);
    p.set([...this.gridMin, 0], 12); p.set([...this.gridMax, 0], 16);
    this.device.queue.writeBuffer(this.uniformBuffer, 0, p);
  }

  dispatch(encoder, pipe, count) {
    const pass = encoder.beginComputePass(); pass.setPipeline(pipe.pipeline); pass.setBindGroup(0, pipe.group); pass.dispatchWorkgroups(Math.ceil(count / 64)); pass.end();
  }

  reset() {
    this.time = 0;
    const q = this.device.queue;
    q.writeBuffer(this.nodeBuffer, 0, this.initialNodes);
    q.writeBuffer(this.prevBuffer, 0, this.initialPrev);
    q.writeBuffer(this.edgeBuffer, 0, this.initialEdges);
    q.writeBuffer(this.tetBuffer, 0, this.initialTets);
    q.writeBuffer(this.tetRestBuffer, 0, this.initialTetRest);
    q.writeBuffer(this.surfaceFaceBuffer, 0, this.initialSurfaceFaces);
    q.writeBuffer(this.correctionAtomic, 0, this.zeroCorrection);
    q.writeBuffer(this.ballCorrection, 0, this.zeroBallCorrection);
    q.writeBuffer(this.densityAtomicBuffer, 0, this.zeroDensity);
    this.resetBalls('center');
    this.prepareDensity();
  }

  setSoftness(v) { this.softness = v; }
  setToughness(v) { this.toughness = v; this.breakStrain = 0.25 + v * 1.20; }

  resetBalls(mode = 'center', mass = 8, height = 4.3) {
    const data = new Float32Array(this.maxBalls * 36);
    const configs = [];
    if (mode === 'multi') {
      configs.push({ x: -1.7, z: 0, y: height, m: mass, r: 0.46, t: 0.08 });
      configs.push({ x: -1.7, z: 0.05, y: height * 1.08, m: mass * 1.55, r: 0.50, t: 1.15 });
      configs.push({ x: -1.7, z: -0.05, y: height * 1.16, m: mass * 2.45, r: 0.55, t: 2.22 });
    } else if (mode === 'offset') {
      configs.push({ x: -0.62, z: 0.62, y: height, m: mass, r: 0.48, t: 0.08, vx: 2.6, vz: -0.25 });
    } else {
      configs.push({ x: -1.7, z: 0, y: height, m: mass, r: 0.48, t: 0.08 });
    }
    configs.forEach((c, i) => {
      const o = i * 36;
      data[o] = c.x; data[o + 1] = c.y; data[o + 2] = c.z; data[o + 3] = c.r;
      data[o + 4] = c.vx || 0; data[o + 5] = 0; data[o + 6] = c.vz || 0; data[o + 7] = c.m;
      data[o + 8] = 0; data[o + 9] = 0; data[o + 10] = 0; data[o + 11] = c.t;
      data.set([0.62, 0.69, 0.72, 1], o + 12);
      data[o + 20] = c.x; data[o + 21] = c.y; data[o + 22] = c.z; data[o + 23] = c.r;
    });
    this.device.queue.writeBuffer(this.ballBuffer, 0, data);
  }

  step(dt = this.dt) {
    this.dt = dt;
    this.writeParams(0);
    this.device.queue.writeBuffer(this.correctionAtomic, 0, this.zeroCorrection);
    this.device.queue.writeBuffer(this.ballCorrection, 0, this.zeroBallCorrection);
    const e = this.device.createCommandEncoder();
    this.dispatch(e, this.predictPipe, this.nodeCount);
    this.dispatch(e, this.fracturePipe, this.tetCount);
    this.dispatch(e, this.resetPipe, this.edgeCount + this.tetCount);
    for (let it = 0; it < this.iterations; it++) {
      this.dispatch(e, this.clearPipe, this.nodeCount);
      this.dispatch(e, this.solvePipe, this.edgeCount + this.tetCount);
      this.dispatch(e, this.collidePipe, this.nodeCount);
      this.dispatch(e, this.applyPipe, this.nodeCount);
    }
    this.dispatch(e, this.integratePipe, this.nodeCount);
    this.dispatch(e, this.ballPipe, this.maxBalls);
    this.device.queue.submit([e.finish()]);
    this.time += dt;
  }

  prepareDensity() {
    this.writeParams(0);
    this.device.queue.writeBuffer(this.densityAtomicBuffer, 0, this.zeroDensity);
    const e = this.device.createCommandEncoder();
    this.dispatch(e, this.densitySplatPipe, this.nodeCount);
    this.dispatch(e, this.densityConvertPipe, this.densityRes[0] * this.densityRes[1] * this.densityRes[2]);
    this.dispatch(e, this.objectPipe, this.maxBalls);
    this.device.queue.submit([e.finish()]);
  }

  async readTets() {
    const staging = this.device.createBuffer({ size: this.tetCount * 64, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder(); enc.copyBufferToBuffer(this.tetBuffer, 0, staging, 0, staging.size); this.device.queue.submit([enc.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const data = new Uint32Array(staging.getMappedRange().slice(0)); staging.unmap(); staging.destroy();
    let active = 0; for (let i = 0; i < this.tetCount; i++) if (data[i * 16 + 5]) active++;
    return { active, total: this.tetCount };
  }

  async readBalls() {
    const staging = this.device.createBuffer({ size: this.maxBalls * 144, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder(); enc.copyBufferToBuffer(this.ballBuffer, 0, staging, 0, staging.size); this.device.queue.submit([enc.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const data = new Float32Array(staging.getMappedRange().slice(0)); staging.unmap(); staging.destroy();
    return data;
  }
}

const JellyShaders = {
  PREDICT: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,softness:f32, toughness:f32,breakStrain:f32,nodeCount:f32,ballCount:f32, counts:vec4<f32>,boundsMin:vec4<f32>,boundsMax:vec4<f32> };
    struct Node { pos:vec4<f32>,vel:vec4<f32> };
    struct Ball { center:vec4<f32>,vel:vec4<f32>,state:vec4<f32>,color:vec4<f32>,angular:vec4<f32>,prev:vec4<f32>,pad0:vec4<f32>,pad1:vec4<f32>,pad2:vec4<f32> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read_write> nodes:array<Node>;
    @group(0) @binding(2) var<storage,read_write> prev:array<vec4<f32>>;
    @group(0) @binding(3) var<storage,read_write> balls:array<Ball>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){
      let i=gid.x;if(i>=u32(p.counts.x)){return;}var n=nodes[i];prev[i]=n.pos;n.vel.y-=p.gravity*p.dt;n.pos.xyz+=n.vel.xyz*p.dt;nodes[i]=n;
    }
  `,
  FRACTURE: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,softness:f32, toughness:f32,breakStrain:f32,nodeCount:f32,ballCount:f32, counts:vec4<f32>,boundsMin:vec4<f32>,boundsMax:vec4<f32> };
    struct Node { pos:vec4<f32>,vel:vec4<f32> };
    struct Tet { i0:u32,i1:u32,i2:u32,i3:u32,restVol:f32,alive:u32,group:u32,strain:f32,e0:u32,e1:u32,e2:u32,e3:u32,e4:u32,e5:u32,lambda:f32,pad:u32 };
    struct Rest { r0:vec4<f32>,r1:vec4<f32>,r2:vec4<f32>,r3:vec4<f32> };
    struct Edge { a:u32,b:u32,rest:f32,lambda:f32,alive:u32,group:u32,pad0:u32,pad1:u32 };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read> nodes:array<Node>;
    @group(0) @binding(2) var<storage,read_write> tets:array<Tet>;
    @group(0) @binding(3) var<storage,read> rests:array<Rest>;
    @group(0) @binding(4) var<storage,read_write> edges:array<Edge>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){
      let i=gid.x;if(i>=u32(p.counts.z)){return;}var t=tets[i];if(t.alive==0u){return;}
      let r=rests[i];let p0=nodes[t.i0].pos.xyz;let p1=nodes[t.i1].pos.xyz;let p2=nodes[t.i2].pos.xyz;let p3=nodes[t.i3].pos.xyz;
      let e1=r.r1.xyz-r.r0.xyz;let e2=r.r2.xyz-r.r0.xyz;let e3=r.r3.xyz-r.r0.xyz;let det=dot(e1,cross(e2,e3));let inv=1.0/(det+0.0000001);
      let c1=p1-p0;let c2=p2-p0;let c3=p3-p0;
      let r0=cross(e2,e3)*inv;let r1=cross(e3,e1)*inv;let r2=cross(e1,e2)*inv;
      let f0=c1*r0.x+c2*r1.x+c3*r2.x;let f1=c1*r0.y+c2*r1.y+c3*r2.y;let f2=c1*r0.z+c2*r1.z+c3*r2.z;
      let f=mat3x3<f32>(f0,f1,f2);let identity=mat3x3<f32>(vec3<f32>(1.0,0.0,0.0),vec3<f32>(0.0,1.0,0.0),vec3<f32>(0.0,0.0,1.0));let d=f-identity;let strain=length(vec3<f32>(d[0][0],d[1][1],d[2][2]))+length(vec3<f32>(d[0][1],d[1][0],0.0))*0.35;
      let vol=abs(dot(c1,cross(c2,c3)))/6.0;let vr=vol/max(abs(t.restVol),0.00001);
      let mainFactor=3.0-2.5*(1.0-clamp(p.toughness,0.0,1.0));let tf=select(mainFactor,3.5,t.group==1u);let factor=select(mainFactor,2.5,t.group==2u);let threshold=p.breakStrain*tf*factor;
      t.strain=strain;
      if(strain>threshold || abs(vr-1.0)>threshold*1.15){
        t.alive=0u;t.lambda=0.0;edges[t.e0].alive=0u;edges[t.e1].alive=0u;edges[t.e2].alive=0u;edges[t.e3].alive=0u;edges[t.e4].alive=0u;edges[t.e5].alive=0u;
      }
      tets[i]=t;
    }
  `,
  RESET: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,softness:f32, toughness:f32,breakStrain:f32,nodeCount:f32,ballCount:f32, counts:vec4<f32>,boundsMin:vec4<f32>,boundsMax:vec4<f32> };
    struct Edge { a:u32,b:u32,rest:f32,lambda:f32,alive:u32,group:u32,pad0:u32,pad1:u32 };
    struct Tet { i0:u32,i1:u32,i2:u32,i3:u32,restVol:f32,alive:u32,group:u32,strain:f32,e0:u32,e1:u32,e2:u32,e3:u32,e4:u32,e5:u32,lambda:f32,pad:u32 };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read_write> edges:array<Edge>;
    @group(0) @binding(2) var<storage,read_write> tets:array<Tet>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){let id=gid.x;let ne=u32(p.counts.y);if(id<ne){edges[id].lambda=0.0;}else{let ti=id-ne;if(ti<u32(p.counts.z)){tets[ti].lambda=0.0;}}}
  `,
  CLEAR: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,softness:f32, toughness:f32,breakStrain:f32,nodeCount:f32,ballCount:f32, counts:vec4<f32>,boundsMin:vec4<f32>,boundsMax:vec4<f32> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read_write> corr:array<atomic<i32>,1024>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i>=u32(p.counts.x)*4u){return;}atomicStore(&corr[i],0);}
  `,
  SOLVE: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,softness:f32, toughness:f32,breakStrain:f32,nodeCount:f32,ballCount:f32, counts:vec4<f32>,boundsMin:vec4<f32>,boundsMax:vec4<f32> };
    struct Node { pos:vec4<f32>,vel:vec4<f32> };
    struct Edge { a:u32,b:u32,rest:f32,lambda:f32,alive:u32,group:u32,pad0:u32,pad1:u32 };
    struct Tet { i0:u32,i1:u32,i2:u32,i3:u32,restVol:f32,alive:u32,group:u32,strain:f32,e0:u32,e1:u32,e2:u32,e3:u32,e4:u32,e5:u32,lambda:f32,pad:u32 };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read> nodes:array<Node>;
    @group(0) @binding(2) var<storage,read_write> edges:array<Edge>;
    @group(0) @binding(3) var<storage,read_write> tets:array<Tet>;
    @group(0) @binding(4) var<storage,read_write> corr:array<atomic<i32>,1024>;
    fn add(i:u32,v:vec3<f32>){atomicAdd(&corr[i*4u],i32(v.x*4096.0));atomicAdd(&corr[i*4u+1u],i32(v.y*4096.0));atomicAdd(&corr[i*4u+2u],i32(v.z*4096.0));}
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){
      let id=gid.x;let ne=u32(p.counts.y);
      if(id<ne){
        var e=edges[id];if(e.alive==0u){return;}
        let a=nodes[e.a].pos.xyz;let b=nodes[e.b].pos.xyz;let d=b-a;let len=length(d);if(len<0.00001){return;}let n=d/len;
        var sf=select(1.0,0.90,e.group==1u);sf=select(sf,0.95,e.group==2u);let comp=(0.000003+p.softness*0.00012)*sf;let alpha=comp/(p.dt*p.dt);
        let dl=(-(len-e.rest)-alpha*e.lambda)/(2.0+alpha);e.lambda+=dl;let c=n*dl;add(e.a,-c);add(e.b,c);edges[id]=e;
      }else{
        let ti=id-ne;if(ti>=u32(p.counts.z)){return;}var t=tets[ti];if(t.alive==0u){return;}
        let p0=nodes[t.i0].pos.xyz;let p1=nodes[t.i1].pos.xyz;let p2=nodes[t.i2].pos.xyz;let p3=nodes[t.i3].pos.xyz;
        let c1=p1-p0;let c2=p2-p0;let c3=p3-p0;let vol=dot(c1,cross(c2,c3))/6.0;
        let g1=cross(c2,c3)/6.0;let g2=cross(c3,c1)/6.0;let g3=cross(c1,c2)/6.0;let g0=-(g1+g2+g3);
        var sf=select(1.0,0.90,t.group==1u);sf=select(sf,0.95,t.group==2u);let comp=(0.00000015+p.softness*0.000010)*sf;let alpha=comp/(p.dt*p.dt);
        let dl=(-(vol-t.restVol)-alpha*t.lambda)/(dot(g0,g0)+dot(g1,g1)+dot(g2,g2)+dot(g3,g3)+alpha);t.lambda+=dl;
        add(t.i0,g0*dl);add(t.i1,g1*dl);add(t.i2,g2*dl);add(t.i3,g3*dl);tets[ti]=t;
      }
    }
  `,
  COLLIDE: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,softness:f32, toughness:f32,breakStrain:f32,nodeCount:f32,ballCount:f32, counts:vec4<f32>,boundsMin:vec4<f32>,boundsMax:vec4<f32> };
    struct Node { pos:vec4<f32>,vel:vec4<f32> };
    struct Ball { center:vec4<f32>,vel:vec4<f32>,state:vec4<f32>,color:vec4<f32>,angular:vec4<f32>,prev:vec4<f32>,pad0:vec4<f32>,pad1:vec4<f32>,pad2:vec4<f32> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read_write> nodes:array<Node>;
    @group(0) @binding(2) var<storage,read> balls:array<Ball>;
    @group(0) @binding(3) var<storage,read_write> corr:array<atomic<i32>,16>;
    fn add(i:u32,v:vec3<f32>){atomicAdd(&corr[i*4u],i32(v.x*4096.0));atomicAdd(&corr[i*4u+1u],i32(v.y*4096.0));atomicAdd(&corr[i*4u+2u],i32(v.z*4096.0));atomicAdd(&corr[i*4u+3u],4096);}
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){
      let i=gid.x;if(i>=u32(p.counts.x)){return;}var n=nodes[i];if(n.vel.w<0.5){return;}var pos=n.pos.xyz;
      if(pos.y<0.018){pos.y=0.018;n.vel.xz*=0.90;}
      for(var bi=0u;bi<u32(p.ballCount);bi++){
        let b=balls[bi];if(p.time<b.state.w){continue;}let d=pos-b.center.xyz;let len=length(d);let rr=b.center.w+0.16;
        if(len<rr&&len>0.0001){let normal=d/len;let pen=rr-len;let heavy=b.vel.w/(b.vel.w+3.0);pos+=normal*pen*(0.35+0.65*heavy);
          let rel=b.vel.xyz-n.vel.xyz;let vn=dot(rel,normal);let impulse=normal*(pen*0.35+max(vn,0.0)*0.055);add(bi,-impulse);
        }
      }
      for(var j=0u;j<u32(p.counts.x);j++){
        if(j==i){continue;}let o=nodes[j];if(u32(o.pos.w)==u32(n.pos.w)){continue;}let d=pos-o.pos.xyz;let len=length(d);if(len<0.38&&len>0.0001){pos+=d/len*(0.38-len)*0.55;}
      }
      n.pos=vec4<f32>(pos,n.pos.w);nodes[i]=n;
    }
  `,
  APPLY: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,softness:f32, toughness:f32,breakStrain:f32,nodeCount:f32,ballCount:f32, counts:vec4<f32>,boundsMin:vec4<f32>,boundsMax:vec4<f32> };
    struct Node { pos:vec4<f32>,vel:vec4<f32> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read_write> nodes:array<Node>;
    @group(0) @binding(2) var<storage,read_write> corr:array<atomic<i32>,1024>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i>=u32(p.counts.x)){return;}let c=vec3<f32>(f32(atomicLoad(&corr[i*4u])),f32(atomicLoad(&corr[i*4u+1u])),f32(atomicLoad(&corr[i*4u+2u])))/4096.0;var n=nodes[i];n.pos.xyz+=c*0.72;n.pos.y=max(n.pos.y,0.018);nodes[i]=n;}
  `,
  INTEGRATE: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,softness:f32, toughness:f32,breakStrain:f32,nodeCount:f32,ballCount:f32, counts:vec4<f32>,boundsMin:vec4<f32>,boundsMax:vec4<f32> };
    struct Node { pos:vec4<f32>,vel:vec4<f32> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read_write> nodes:array<Node>;
    @group(0) @binding(2) var<storage,read> prev:array<vec4<f32>>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i>=u32(p.counts.x)){return;}var n=nodes[i];n.pos.y=max(n.pos.y,0.018);var v=(n.pos.xyz-prev[i].xyz)/p.dt*0.996;if(n.pos.y<=0.0181){v.xz*=0.98;}let sp=length(v);if(sp>12.0){v*=12.0/sp;}n.vel=vec4<f32>(v,n.vel.w);nodes[i]=n;}
  `,
  BALL_UPDATE: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,softness:f32, toughness:f32,breakStrain:f32,nodeCount:f32,ballCount:f32, counts:vec4<f32>,boundsMin:vec4<f32>,boundsMax:vec4<f32> };
    struct Ball { center:vec4<f32>,vel:vec4<f32>,state:vec4<f32>,color:vec4<f32>,angular:vec4<f32>,prev:vec4<f32>,pad0:vec4<f32>,pad1:vec4<f32>,pad2:vec4<f32> };
    struct Node { pos:vec4<f32>,vel:vec4<f32> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read_write> balls:array<Ball>;
    @group(0) @binding(2) var<storage,read_write> corr:array<atomic<i32>,16>;
    @group(0) @binding(3) var<storage,read> nodes:array<Node>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){
      let i=gid.x;if(i>=u32(p.ballCount)){return;}var b=balls[i];if(p.time<b.state.w){return;}
      var vel=b.vel.xyz;vel.y-=p.gravity*p.dt;vel*=0.999;
      let count=max(f32(atomicLoad(&corr[i*4u+3u]))/4096.0,1.0);let c=vec3<f32>(f32(atomicLoad(&corr[i*4u])),f32(atomicLoad(&corr[i*4u+1u])),f32(atomicLoad(&corr[i*4u+2u])))/4096.0/count;
      if(count>1.5 && b.state.x<0.5){let impact=max(-vel.y,0.0);let restitution=clamp(10.0/max(b.vel.w,1.0),0.25,0.82);vel.y=max(vel.y,impact*restitution);vel.xz*=0.85;b.state.x=1.0;}
      vel+=c*0.008;if(count>1.5){vel*=0.999;}var pos=b.center.xyz+vel*p.dt;
      var hitN=vec3<f32>(0.0,1.0,0.0);var hitPen=0.0;
      for(var j=0u;j<u32(p.counts.x);j++){
        let q=nodes[j];if(q.vel.w<0.5){continue;}let d=pos-q.pos.xyz;let len=length(d);let rr=b.center.w+0.20;
        if(len<rr){let pen=rr-len;if(pen>hitPen){hitPen=pen;hitN=select(vec3<f32>(0.0,1.0,0.0),d/max(len,0.0001),len>0.0001);}}
      }
      if(hitPen>0.0){pos+=hitN*hitPen;let vn=dot(vel,hitN);if(vn<0.0){let rest=clamp(7.5/max(b.vel.w,1.0),0.28,0.68);vel-=hitN*(1.0+rest)*vn;vel*=0.90;b.angular+=vec4<f32>(cross(hitN,vel)*0.10,0.0);b.state.x=1.0;}}
      let centers=array<vec3<f32>,3>(vec3<f32>(-1.7,1.30,0.0),vec3<f32>(3.0,0.76,-1.25),vec3<f32>(3.7,0.63,1.55));
      let radii=array<vec3<f32>,3>(vec3<f32>(2.10,1.25,1.65),vec3<f32>(1.125,0.725,1.025),vec3<f32>(0.90,0.575,0.80));
      var ellPen=0.0;var ellN=vec3<f32>(0.0,1.0,0.0);var ellGroup=0u;
      for(var gi=0u;gi<3u;gi++){
        let c=centers[gi];let rr=radii[gi];let q=(pos-c)/rr;let k0=length(q);let k1=length(q/rr);var inset=select(0.26,0.08,gi==1u);inset=select(inset,0.16,gi==2u);let dist=k0*(k0-1.0)/max(k1,0.0001)-inset;let pen=b.center.w-dist;
        if(pen>ellPen){ellPen=pen;ellN=normalize(q/(rr*rr)+vec3<f32>(0.00001));ellGroup=gi;}
      }
      if(ellPen>0.0){pos+=ellN*ellPen;let vn=dot(vel,ellN);if(vn<0.0){var rest=select(0.58,0.76,ellGroup==1u);rest=select(rest,0.66,ellGroup==2u);vel-=ellN*(1.0+rest)*vn;vel*=0.93;b.angular+=vec4<f32>(cross(ellN,vel)*0.12,0.0);b.state.x=1.0;}}
      let r=b.center.w;if(pos.y<r){pos.y=r;if(vel.y<0.0){vel.y=-vel.y*0.43;}vel.xz*=0.997;b.angular.x+=vel.z*p.dt*6.0;b.angular.z-=vel.x*p.dt*6.0;}
      if(pos.x<-7.75+r){pos.x=-7.75+r;vel.x=abs(vel.x)*0.5;}if(pos.x>7.75-r){pos.x=7.75-r;vel.x=-abs(vel.x)*0.5;}
      if(pos.z<-4.25+r){pos.z=-4.25+r;vel.z=abs(vel.z)*0.5;}if(pos.z>4.25-r){pos.z=4.25-r;vel.z=-abs(vel.z)*0.5;}
      for(var j=0u;j<u32(p.ballCount);j++){if(j==i){continue;}let o=balls[j];if(p.time<o.state.w){continue;}let d=pos-o.center.xyz;let len=length(d);let rr=r+o.center.w;if(len<rr&&len>0.0001){let n=d/len;let wi=1.0/b.vel.w;let wj=1.0/o.vel.w;pos+=n*(rr-len)*wi/(wi+wj);let vn=dot(vel-o.vel.xyz,n);if(vn<0.0){let imp=-1.45*vn/(wi+wj);vel+=n*imp*wi;b.angular+=vec4<f32>(cross(n,vel)*0.08,0.0);}}}
      b.prev=vec4<f32>(b.center.xyz,r);b.center=vec4<f32>(pos,r);b.vel=vec4<f32>(vel,b.vel.w);balls[i]=b;
    }
  `,
  DENSITY_SPLAT: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,softness:f32, toughness:f32,breakStrain:f32,nodeCount:f32,ballCount:f32, counts:vec4<f32>,boundsMin:vec4<f32>,boundsMax:vec4<f32> };
    struct Node { pos:vec4<f32>,vel:vec4<f32> };
    struct DensityAtomic { r:array<atomic<u32>,451584>,g:array<atomic<u32>,451584>,b:array<atomic<u32>,451584>,a:array<atomic<u32>,451584> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read> nodes:array<Node>;
    @group(0) @binding(2) var<storage,read_write> dens:DensityAtomic;
    fn idx(c:vec3<i32>)->i32{return c.x+c.y*112+c.z*112*56;}
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){
      let i=gid.x;if(i>=u32(p.counts.x)){return;}let n=nodes[i];let res=vec3<f32>(112.0,56.0,72.0);let gc=(n.pos.xyz-p.boundsMin.xyz)/(p.boundsMax.xyz-p.boundsMin.xyz)*res;let base=vec3<i32>(floor(gc));let group=u32(n.pos.w);
      for(var z=-6;z<=6;z++){for(var y=-6;y<=6;y++){for(var x=-6;x<=6;x++){
        let c=base+vec3<i32>(x,y,z);if(any(c<vec3<i32>(0))||any(c>=vec3<i32>(112,56,72))){continue;}let off=vec3<f32>(f32(x),f32(y),f32(z));let w=exp(-dot(off,off)/14.0)/10.0;let k=idx(c);let v=u32(w*4096.0);
        if(group==0u){atomicAdd(&dens.r[k],v);}else if(group==1u){atomicAdd(&dens.g[k],v);}else{atomicAdd(&dens.b[k],v);}
      }}}
    }
  `,
  DENSITY_CONVERT: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,softness:f32, toughness:f32,breakStrain:f32,nodeCount:f32,ballCount:f32, counts:vec4<f32>,boundsMin:vec4<f32>,boundsMax:vec4<f32> };
    struct DensityAtomic { r:array<atomic<u32>,451584>,g:array<atomic<u32>,451584>,b:array<atomic<u32>,451584>,a:array<atomic<u32>,451584> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read_write> dens:DensityAtomic;
    @group(0) @binding(2) var outTex:texture_storage_3d<rgba16float,write>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){if(p.dt<0.0){return;}let i=gid.x;if(i>=451584u){return;}let x=i32(i%112u);let y=i32((i/112u)%56u);let z=i32(i/(112u*56u));let v=vec4<f32>(f32(atomicLoad(&dens.r[i])),f32(atomicLoad(&dens.g[i])),f32(atomicLoad(&dens.b[i])),0.0)/4096.0;textureStore(outTex,vec3<i32>(x,y,z),v);}
  `,
  PREPARE_OBJECTS: /* wgsl */`
    struct Params { dt:f32,time:f32,gravity:f32,softness:f32, toughness:f32,breakStrain:f32,nodeCount:f32,ballCount:f32, counts:vec4<f32>,boundsMin:vec4<f32>,boundsMax:vec4<f32> };
    struct Ball { center:vec4<f32>,vel:vec4<f32>,state:vec4<f32>,color:vec4<f32>,angular:vec4<f32>,prev:vec4<f32>,pad0:vec4<f32>,pad1:vec4<f32>,pad2:vec4<f32> };
    struct Object { center:vec4<f32>,color:vec4<f32>,params:vec4<f32>,state:vec4<f32> };
    @group(0) @binding(0) var<uniform> p:Params;
    @group(0) @binding(1) var<storage,read> balls:array<Ball>;
    @group(0) @binding(2) var<storage,read_write> objects:array<Object>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid:vec3<u32>){let i=gid.x;if(i>=u32(p.ballCount)){return;}let b=balls[i];objects[i]=Object(b.center,b.color,vec4<f32>(1.0),vec4<f32>(b.state.w,0.86,0.16,select(0.0,1.0,p.time>=b.state.w)));}
  `,
};
