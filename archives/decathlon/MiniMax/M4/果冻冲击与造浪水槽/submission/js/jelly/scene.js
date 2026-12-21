/* 场景一：重球冲击果冻 —— 舞台、三块果冻、重球、触发与渲染 */
(function (root) {
  'use strict';
  const M = root.M3, JM = root.JMesh, Geo = root.Geo;
  const { SoftBody, JellyWorld } = root.JellySim;

  const TICK = 1 / 60;    // 一个物理步对应的演示时间
  const SUB = 8;          // 每个物理步的子步数

  // 舞台上的三块果冻：形状、软硬、结实程度各不相同
  const DEFAULT_DEFS = [
    { name: 'A', label: '草莓圆柱', kind: 'cyl', cx: 0, cz: 0, R: 0.085, H: 0.11, rr: 0.022, stiff: 0.10, tough: 0.70, color: [0.96, 0.13, 0.22], density: 16 },
    { name: 'B', label: '青柠方块', kind: 'box', cx: 0.27, cz: -0.07, W: 0.125, H: 0.125, D: 0.125, rr: 0.014, stiff: 0.55, tough: 0.85, color: [0.33, 0.86, 0.22], density: 18 },
    { name: 'C', label: '芒果圆顶', kind: 'dome', cx: -0.25, cz: -0.11, R: 0.095, H: 0.075, stiff: 0.02, tough: 0.45, color: [1.0, 0.58, 0.08], density: 14 },
  ];

  const BALL_MATS = {
    steel: { color: [0.80, 0.82, 0.86], mat: [1, 0.16, 1, 0] },
    stone: { color: [0.56, 0.53, 0.49], mat: [2, 0.55, 0, 0] },
    brass: { color: [0.95, 0.70, 0.30], mat: [1, 0.2, 1, 0] },
  };

  class JellyScene {
    constructor(renderer, hooks) {
      this.r = renderer;
      this.hooks = hooks || {};
      this.world = new JellyWorld({ h: 0.012, iters: 1, relax: 6, tableR: 0.9 });
      this.time = 0;
      this.jellies = [];
      this.pending = [];
      this.params = { mass: 0.8, radius: 0.036, height: 0.3, target: 0, mat: 'steel' };
      this.defs = JSON.parse(JSON.stringify(DEFAULT_DEFS));
      this.camera = { pos: [0.0, 0.36, 1.0], target: [0.03, 0.07, 0.0], fov: 32 };
      this.light = { dir: [0.42, 0.82, 0.40], color: [1.0, 0.95, 0.88], center: [0, 0.05, 0], extent: 0.8, shadow: 1, ambient: 1.0 };
      const r = this.r;
      this.meshSphere = r.createMesh(Geo.sphere(48, 28));
      this.meshTable = r.createMesh(Geo.cylinder(0.9, 0.05, 96, 0.006));
      this.meshPedestal = r.createMesh(Geo.cylinder(0.13, 0.72, 40, 0));
      this.meshFloor = r.createMesh(Geo.quad(16, 16));
      this.build();
    }

    // 按当前参数重建全部果冻
    build() {
      const r = this.r;
      for (const j of this.jellies) if (j.mesh) r.destroyMesh(j.mesh);
      this.world.clear();
      this.jellies = [];
      this.pending = [];
      this.time = 0;
      const skin = this.world.skin;
      for (const d of this.defs) {
        let shape;
        if (d.kind === 'cyl') shape = JM.cylinder(d.cx, d.cz, skin, d.R, d.H, d.rr);
        else if (d.kind === 'dome') shape = JM.dome(d.cx, d.cz, skin, d.R, d.H);
        else shape = JM.roundBox([d.cx, skin + d.H / 2, d.cz], [d.W / 2, d.H / 2, d.D / 2], d.rr);
        const mesh = JM.buildLattice(shape, this.world.h, skin);
        const body = new SoftBody(mesh, { name: d.name, stiffness: d.stiff, toughness: d.tough });
        this.world.addBody(body);
        this.jellies.push({ def: d, body, mesh: null, rm: null, ver: -1, top: skin + d.H });
      }
      this._refreshMeshes();
    }

    reset() { this.build(); }

    setJellyParam(i, key, val) {
      this.defs[i][key] = val;
      this.jellies[i].body.setMaterial(this.defs[i].stiff, this.defs[i].tough);
    }

    _refreshMeshes() {
      const r = this.r;
      for (const j of this.jellies) {
        if (j.body.version === j.ver && j.mesh) continue;
        j.ver = j.body.version;
        j.rm = j.body.buildRenderMesh();
        if (j.mesh) r.destroyMesh(j.mesh);
        j.mesh = r.createMesh({ positions: new Float32Array(j.rm.cap * 3), capacity: j.rm.cap });
        j.mesh.data = new Float32Array(j.rm.cap * 8);
        r.setIndices(j.mesh, j.rm.tris, j.rm.tris.length);
      }
    }

    topOf(i) { return this.jellies[i].body.topY(); }

    spawnBall(o) {
      const m = BALL_MATS[o.mat || this.params.mat] || BALL_MATS.steel;
      return this.world.addBall({ c: o.c, v: o.v || [0, 0, 0], w: o.w || [0, 0, 0], R: o.R || this.params.radius, M: o.M || this.params.mass, mat: o.mat || this.params.mat, e: 0.4, mu: 0.5 });
    }

    // 三种冲击：center 正中 / offset 偏心斜向 / multi 连续
    trigger(type, opt) {
      opt = opt || {};
      const p = this.params;
      const ti = opt.target !== undefined ? opt.target : p.target;
      const d = this.defs[ti];
      const top = this.topOf(ti);
      const R = opt.radius || p.radius, M = opt.mass || p.mass, H = opt.height !== undefined ? opt.height : p.height;
      const mat = opt.mat || p.mat;
      if (type === 'center') {
        this.spawnBall({ c: [d.cx, top + R + H, d.cz], R, M, mat });
      } else if (type === 'offset') {
        // 斜向撞上果冻肩部
        const vx = opt.vx !== undefined ? opt.vx : 1.0;
        const off = opt.off !== undefined ? opt.off : -0.055;
        const h = H * 0.6;
        const tf = Math.sqrt(2 * h / 9.81);
        this.spawnBall({ c: [d.cx + off - vx * tf, top + R + h, d.cz + 0.004], v: [vx, 0, 0], R, M, mat });
      } else if (type === 'multi') {
        const ms = opt.masses || [M * 0.5, M * 1.0, M * 2.6];
        const ts = opt.times || [0, 0.85, 1.7];
        const offs = opt.offs || [0.014, -0.012, 0.0];
        const mats = opt.mats || [mat, mat, mat];
        for (let k = 0; k < ms.length; k++) {
          this.pending.push({ t: this.time + ts[k], o: { c: [d.cx + offs[k], top + R + H + (k === ms.length - 1 ? 0.04 : 0), d.cz - offs[k] * 0.6], R: R * (k === ms.length - 1 ? 1.12 : 1), M: ms[k], mat: mats[k] } });
        }
      }
    }

    tick(dt) {
      // 到点的球释放
      for (let i = this.pending.length - 1; i >= 0; i--) {
        if (this.pending[i].t <= this.time + 1e-6) { this.spawnBall(this.pending[i].o); this.pending.splice(i, 1); }
      }
      this.world.tick(dt, SUB);
      if (this.hooks.onEvents && this.world.events.length) { this.hooks.onEvents(this.world.events); this.world.events.length = 0; }
      this.time += dt;
    }

    // 渲染一帧；alpha 为与上一个物理步之间的插值系数
    render(alpha, frameIndex) {
      const r = this.r, dev = r.device;
      this._refreshMeshes();
      for (const j of this.jellies) {
        const rm = j.rm;
        j.body.updateRenderMesh(rm, alpha);
        if (rm.cap > j.mesh.capacity) { r.destroyMesh(j.mesh); j.mesh = r.createMesh({ positions: new Float32Array(rm.cap * 3), capacity: rm.cap }); j.mesh.data = new Float32Array(rm.cap * 8); r.setIndices(j.mesh, rm.tris, rm.tris.length); }
        const data = j.mesh.data, nv = rm.nv;
        const pos = rm.pos, nrm = rm.nrm, st = rm.stress, cr = rm.crack;
        for (let v = 0; v < nv; v++) {
          const o = v * 8, k = v * 3;
          data[o] = pos[k]; data[o + 1] = pos[k + 1]; data[o + 2] = pos[k + 2];
          data[o + 3] = nrm[k]; data[o + 4] = nrm[k + 1]; data[o + 5] = nrm[k + 2];
          data[o + 6] = cr[v]; data[o + 7] = st[v];
        }
        r.updateMeshRaw(j.mesh, data, nv);
        if (rm.nt * 3 > j.mesh.ibCapacity) r.setIndices(j.mesh, rm.tris, rm.tris.length * 2);
        r.updateIndices(j.mesh, rm.tris, rm.nt * 3);
      }
      r.beginInstances();
      const I = M.m4.identity(M.m4.create());
      const floorM = M.m4.fromTRS(M.m4.create(), [0, -0.77, 0], [0, 0, 0, 1], 1);
      // 地面四边形绕 x 轴转到水平
      const fq = M.q.norm([Math.sin(-Math.PI / 4), 0, 0, Math.cos(-Math.PI / 4)]);
      M.m4.fromTRS(floorM, [0, -0.77, 0], fq, 1);
      const iFloor = r.addInstance(floorM, [0.10, 0.105, 0.125], [6, 0.9, 0, 0]);
      const pedM = M.m4.fromTRS(M.m4.create(), [0, -0.77, 0], [0, 0, 0, 1], 1);
      const iPed = r.addInstance(pedM, [0.16, 0.165, 0.18], [6, 0.6, 0, 0]);
      const tabM = M.m4.fromTRS(M.m4.create(), [0, -0.05, 0], [0, 0, 0, 1], 1);
      const iTab = r.addInstance(tabM, [0.46, 0.45, 0.44, 0.9], [0, 0.42, 0, 0]);
      const ballInst = [];
      for (const b of this.world.balls) {
        if (!b.active) continue;
        const a = alpha === undefined ? 1 : alpha;
        const c = [b.tc[0] + (b.c[0] - b.tc[0]) * a, b.tc[1] + (b.c[1] - b.tc[1]) * a, b.tc[2] + (b.c[2] - b.tc[2]) * a];
        const q = M.q.nlerp(b.tq, b.q, a);
        const m = BALL_MATS[b.mat] || BALL_MATS.steel;
        const inst = r.addInstance(M.m4.fromTRS(M.m4.create(), c, q, b.R), m.color, [m.mat[0] + 10, m.mat[1], m.mat[2], 0]);
        ballInst.push(inst);
      }
      const jellyInst = [];
      for (const j of this.jellies) {
        const d = j.def;
        jellyInst.push(r.addInstance(I, [d.color[0], d.color[1], d.color[2], d.density / 16], [0, 0, 0, 0]));
      }
      r.flushInstances();
      r.setCamera(this.camera, this.light, { time: this.time, alpha: alpha || 0, frame: frameIndex || 0, ground: 0.5 });

      const enc = dev.createCommandEncoder();
      const shadowDraws = [];
      for (const i of ballInst) shadowDraws.push([this.meshSphere, i]);
      for (let k = 0; k < this.jellies.length; k++) shadowDraws.push([this.jellies[k].mesh, jellyInst[k]]);
      r.shadowPass(enc, shadowDraws);

      let p = enc.beginRenderPass({
        colorAttachments: [{ view: r.colorHDR.createView(), clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: r.depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      p.setPipeline(r.pBackground); p.setBindGroup(0, r.bgJelly); p.draw(3);
      p.setPipeline(r.pOpaque); p.setBindGroup(0, r.bgJelly);
      r.draw(p, this.meshFloor, iFloor);
      r.draw(p, this.meshPedestal, iPed);
      r.draw(p, this.meshTable, iTab);
      for (const i of ballInst) r.draw(p, this.meshSphere, i);
      p.end();

      // 果冻背面深度（求厚度）
      p = enc.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: r.jellyBack.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      p.setPipeline(r.pJellyBack); p.setBindGroup(0, r.frameOnlyBG);
      for (let k = 0; k < this.jellies.length; k++) r.draw(p, this.jellies[k].mesh, jellyInst[k]);
      p.end();

      // 由远及近逐块绘制，每块都折射它身后的画面
      const order = this.jellies.map((j, k) => ({ k, d: M.v3.dist(j.body.bounds(), this.camera.pos) })).sort((a, b) => b.d - a.d);
      for (const o of order) {
        r.copyScene(enc);
        p = enc.beginRenderPass({
          colorAttachments: [{ view: r.colorHDR.createView(), loadOp: 'load', storeOp: 'store' }],
          depthStencilAttachment: { view: r.depth.createView(), depthLoadOp: 'load', depthStoreOp: 'store' },
        });
        p.setPipeline(r.pJellyFront); p.setBindGroup(0, r.bgJelly);
        r.draw(p, this.jellies[o.k].mesh, jellyInst[o.k]);
        p.end();
      }
      r.finish(enc);
      dev.queue.submit([enc.finish()]);
    }
  }

  JellyScene.TICK = TICK;
  JellyScene.BALL_MATS = BALL_MATS;
  root.JellyScene = JellyScene;
})(typeof window !== 'undefined' ? window : globalThis);
