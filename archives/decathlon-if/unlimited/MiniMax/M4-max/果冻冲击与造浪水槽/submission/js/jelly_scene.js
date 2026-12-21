'use strict';
/* 场景一：重球冲击果冻（渲染 + 触发逻辑） */
(function () {
  const G = window.G;
  const R = G.R;

  const JELLY_WGSL = /* wgsl */`
${G.wgsl.globals}
${G.wgsl.util}
${R.objStruct}
struct Node { pos: vec4f, prev: vec4f, vel: vec4f, nrm: vec4f };
@group(0) @binding(0) var<uniform> gl: Globals;
@group(0) @binding(1) var shadowO: texture_depth_2d;
@group(0) @binding(2) var shadowJ: texture_depth_2d;
@group(0) @binding(3) var shadowJC: texture_2d<f32>;
@group(0) @binding(4) var shadowSmp: sampler_comparison;
@group(0) @binding(5) var linSmp: sampler;
@group(1) @binding(0) var<storage, read> nodes: array<Node>;
@group(1) @binding(1) var<storage, read> surfIdx: array<u32>;
@group(2) @binding(0) var<uniform> ob: ObjU;
@group(3) @binding(0) var sceneTex: texture_2d<f32>;
@group(3) @binding(1) var sceneDepthTex: texture_depth_2d;
@group(3) @binding(2) var thickTex: texture_2d<f32>;
@group(3) @binding(3) var smp: sampler;
${G.wgsl.shadow}
struct JVOut { @builtin(position) pos: vec4f, @location(0) wpos: vec3f, @location(1) n: vec3f, @location(2) viewZ: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> JVOut {
  var o: JVOut;
  let nd = nodes[vi];
  o.pos = gl.viewProj * vec4f(nd.pos.xyz, 1.0);
  o.wpos = nd.pos.xyz; o.n = nd.nrm.xyz;
  o.viewZ = -(gl.view * vec4f(nd.pos.xyz, 1.0)).z;
  return o;
}
@vertex fn vsShadow(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  return gl.lightVP * vec4f(nodes[vi].pos.xyz, 1.0);
}
@fragment fn fsShadow() -> @location(0) vec4f { return vec4f(ob.color.rgb, 1.0); }
@fragment fn fsThick(i: JVOut, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  return vec4f(select(1.0, -1.0, ff) * (i.viewZ - gl.misc.z), 0.0, 0.0, 1.0);
}
@fragment fn fs(i: JVOut) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  let uv = i.pos.xy * gl.res.zw;
  let nf = gl.nearFar.xy;
  let frontD = i.viewZ;
  let sceneD = linDepth(textureLoad(sceneDepthTex, px, 0), nf);
  var thick = clamp(textureLoad(thickTex, px, 0).r, 0.0, 0.6);
  thick = min(thick, max(sceneD - frontD, 0.0));
  var N = normalize(i.n);
  let V = normalize(gl.camPos.xyz - i.wpos);
  if (dot(N, V) < 0.0) { N = -N; }
  let L = normalize(gl.lightDir.xyz);
  let nv = (gl.view * vec4f(N, 0.0)).xyz;
  // 背景折射
  let k = 0.05 * (1.0 - exp(-thick * 24.0));
  var ruv = uv - nv.xy * k * vec2f(gl.res.y * gl.res.z, 1.0);
  ruv = clamp(ruv, vec2f(0.002), vec2f(0.998));
  let rd = linDepth(textureLoad(sceneDepthTex, vec2i(ruv * gl.res.xy), 0), nf);
  if (rd < frontD) { ruv = uv; }
  let bg = textureSampleLevel(sceneTex, smp, ruv, 0.0).rgb;
  let col = ob.color.rgb; let dens = ob.params2.x;
  let sigma = (vec3f(1.0) - col) * dens;
  let T = exp(-sigma * thick);
  let sh = sceneShadow(i.wpos, N);
  let keyCol = vec3f(1.0, 0.96, 0.90) * 2.0;
  let wrap = clamp((dot(N, L) + 0.6) / 1.6, 0.0, 1.0);
  let back = pow(clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0), 2.0);
  let inner = 1.0 - exp(-thick * 10.0);
  let scat = col * inner * (keyCol * (wrap * sh.x * 0.17 + 0.24 * back) + ambient(N) * 0.55);
  var c = bg * T + scat;
  // 表面：菲涅尔反射 + 高光
  let ndv = max(dot(N, V), 0.0);
  let fres = 0.045 + 0.955 * pow(1.0 - ndv, 5.0);
  let Rv = reflect(-V, N);
  c = c * (1.0 - fres * 0.8) + envColor(Rv, L) * fres * 1.25;
  c += keyCol * ggx(N, V, L, 0.09) * max(dot(N, L), 0.0) * sh.x * 0.3;
  return vec4f(c, 1.0);
}
`;

  class JellyScene {
    constructor() {
      this.name = 'jelly';
      this.sim = new G.JellySim();
      this.pending = [];
      this.params = { mass: 1.2, height: 0.32, E: 26000, tough: 0.42, kind: 'metal', target: 0 };
      this.audioEvents = [];
      this.targets = null;
      this.focus = [0, 0.06, 0];
      this.sceneTime = 0;
    }

    async init() {
      const d = G.device;
      await this.sim.init();
      const mod = await G.shader(JELLY_WGSL, 'jellyRender');
      this.mod = mod;
      this.layNodes = G.layout(['ro', 'ro'], G.S.VERTEX);
      this.layJ = G.layout(['tex', 'depth', 'texU', 'smp'], G.S.FRAGMENT);
      const HDR = 'rgba16float';
      const ds = (write, cmp) => ({ format: 'depth32float', depthWriteEnabled: write, depthCompare: cmp || 'less' });
      this.pJelly = G.render({ layouts: [R.lay0, this.layNodes, R.layObj, this.layJ], module: mod, vs: 'vs', fs: 'fs', targets: [{ format: HDR }], depth: ds(true), cull: 'back' });
      this.pJellyThick = G.render({ layouts: [R.lay0, this.layNodes], module: mod, vs: 'vs', fs: 'fsThick', targets: [{ format: G.float32Blend ? 'r32float' : 'r16float', blend: G.blend('one', 'one') }], cull: 'none' });
      this.pJellyShadow = G.render({ layouts: [R.lay0, this.layNodes, R.layObj], module: mod, vs: 'vsShadow', fs: 'fsShadow', targets: [{ format: 'rgba8unorm' }], depth: ds(true), cull: 'back' });
      this.bgNodes = G.bindGroup(this.layNodes, [this.sim.bNodes, this.sim.bSurfIdx]);
      this.bgBall = G.bindGroup(R.layBall, [this.sim.bBalls]);
      this.sim.build(G.BODY_DEFS);
      this.placeRestBalls();
      this.enter();
    }

    // 进入场景：清掉水槽全局量，设置果冻列表与默认机位
    enter() {
      G.setTank(0, 0, 0, 0, 0, 0, 0, 0);
      this.updateJellyGlobals();
      G.camera.pos = [0.05, 0.46, 1.0]; G.camera.target = [0.03, 0.04, 0.10]; G.camera.fov = 30;
      G.light.center = [0, 0.06, 0]; G.light.extent = 1.3;
    }

    updateJellyGlobals() {
      const list = this.sim.bodies.map((b) => {
        const dd = b.def.dims;
        const H = dd.H || 2 * dd.hy;
        const rad = Math.max(dd.R0 || dd.hx || dd.R, dd.R1 || dd.hx || dd.R) || 0.07;
        return { c: [b.def.pos[0], b.def.pos[1] + H * 0.5, b.def.pos[2]], r: Math.max(rad, H * 0.5) * 1.02, col: b.color };
      });
      G.setJellies(list);
    }

    placeRestBalls() {
      // 台上预先放置的两颗球（供滚落后相碰）
      this.sim.spawnBall({ mass: 0.45, kind: 'stone', pos: [0.075, 0.0355, 0.33], vel: [0, 0, 0], color: [0.6, 0.6, 0.6] });
      this.sim.spawnBall({ mass: 0.9, kind: 'metal', pos: [0.13, 0.031, 0.50], vel: [0, 0, 0], color: [0.9, 0.9, 0.9] });
    }

    reset() {
      this.sim.build(G.BODY_DEFS);
      this.pending = [];
      this.audioEvents = [];
      this.sceneTime = 0;
      this.placeRestBalls();
      this.updateJellyGlobals();
    }

    setParams(p) {
      Object.assign(this.params, p);
      for (const b of this.sim.bodies) {
        const E = b.index === this.params.target ? this.params.E : b.def.E0 !== undefined ? b.def.E0 : b.def.E;
        const tough = b.index === this.params.target ? this.params.tough : b.def.tough0 !== undefined ? b.def.tough0 : b.def.tough;
        b.def.E0 = b.def.E0 !== undefined ? b.def.E0 : b.def.E;
        b.def.tough0 = b.def.tough0 !== undefined ? b.def.tough0 : b.def.tough;
        this.sim.setMaterial(b.index, E, tough);
      }
    }

    // spec: { body, mass, height, kind, offset:[x,z], lateral:[vx,vz], delay, vy0, spin }
    dropBall(spec) {
      const b = this.sim.bodies[spec.body || 0];
      const mass = spec.mass || this.params.mass;
      const kind = spec.kind || this.params.kind;
      const rho = kind === 'stone' ? 2700 : 7800;
      const r = Math.cbrt((3 * mass) / (4 * Math.PI * rho));
      const off = spec.offset || [0, 0];
      const pos = [b.def.pos[0] + off[0], b.top + (spec.height !== undefined ? spec.height : this.params.height) + r, b.def.pos[2] + off[1]];
      const vel = [spec.lateral ? spec.lateral[0] : 0, spec.vy0 || 0, spec.lateral ? spec.lateral[1] : 0];
      const full = { mass, kind, pos, vel, angVel: spec.spin || [0, 0, 0], color: kind === 'stone' ? [0.6, 0.6, 0.6] : [0.93, 0.93, 0.95] };
      if (spec.now) this.sim.spawnBall(full);
      else this.pending.push({ t: this.sim.simTime + (spec.delay || 0), spec: full });
    }
    trigger(kind, o) {
      o = o || {};
      if (kind === 'center') {
        this.dropBall({ body: this.params.target, offset: [0, 0] });
      } else if (kind === 'offset') {
        const ang = o.angle !== undefined ? o.angle : 0.3;
        const off = (o.frac || 0.62) * 0.086;
        this.dropBall({ body: this.params.target, offset: [Math.cos(ang) * off, Math.sin(ang) * off], lateral: o.lateral || [-0.35, 0.15] });
      } else if (kind === 'multi') {
        const n = o.count || 3;
        for (let i = 0; i < n; i++) this.dropBall({ body: this.params.target, mass: (o.mass || this.params.mass) * (1 + i * (o.grow || 0.55)), height: (o.height || this.params.height) + i * (o.rise || 0.1), delay: i * (o.gap || 0.5), offset: [(i % 2 ? 0.006 : -0.004), (i % 2 ? -0.004 : 0.005)] });
      }
    }

    resize(w, h) {
      if (this.targets && this.targets.w === w && this.targets.h === h) return;
      if (this.targets) for (const k of ['sceneColor', 'sceneDepth', 'jellyDepth', 'thick', 'compColor']) this.targets[k].destroy();
      const T = G.T, AT = T.RENDER_ATTACHMENT | T.TEXTURE_BINDING;
      const t = {
        w, h,
        sceneColor: G.texture(w, h, 'rgba16float', AT | T.COPY_SRC, 'sceneColor'),
        sceneDepth: G.texture(w, h, 'depth32float', AT | T.COPY_SRC, 'sceneDepth'),
        jellyDepth: G.texture(w, h, 'depth32float', T.RENDER_ATTACHMENT | T.COPY_DST, 'jellyDepth'),
        thick: G.texture(w, h, G.float32Blend ? 'r32float' : 'r16float', AT, 'jellyThick'),
        compColor: G.texture(w, h, 'rgba16float', AT | T.COPY_DST, 'compColor'),
      };
      t.sceneColorV = t.sceneColor.createView(); t.sceneDepthV = t.sceneDepth.createView(); t.jellyDepthV = t.jellyDepth.createView();
      t.thickV = t.thick.createView(); t.compColorV = t.compColor.createView();
      t.bgJ = G.bindGroup(this.layJ, [t.sceneColorV, t.sceneDepthV, t.thickV, R.linSmp]);
      this.targets = t;
    }

    async update(dt) {
      this.audioEvents = [];
      const sim = this.sim;
      for (const p of this.pending) {
        if (!p.done && sim.simTime >= p.t - 1e-6) { sim.spawnBall(p.spec); p.done = true; }
      }
      const cracksBefore = sim.fractureLog.length;
      await sim.stepFrame(dt, Math.max(4, Math.min(20, Math.round(dt * 1200))));
      this.sceneTime += dt;
      for (const b of sim.balls) {
        if (!b || !b.active) continue;
        const f = b.force || 0;
        const prev = b.fSmooth || 0;
        b.fSmooth = Math.max(prev * 0.82, f);
        if (f > 12 && prev < 0.45 * f) this.audioEvents.push({ type: 'impact', mag: Math.min(1, Math.sqrt(f / 900)), body: this.params.target, stiffness: this.params.E });
        if (f > 6 && f < prev * 0.6 && prev > 60) this.audioEvents.push({ type: 'rebound', mag: Math.min(1, Math.sqrt(prev / 900)) });
      }
      for (const e of sim.events) {
        if (e.kind === 2 && e.mag > 0.12) this.audioEvents.push({ type: 'thud', mag: Math.min(1, e.mag * 0.9), metal: sim.balls[e.ball] && sim.balls[e.ball].kind === 0 });
        if (e.kind === 3 && e.mag > 0.08) this.audioEvents.push({ type: 'clink', mag: Math.min(1, e.mag * 1.6), metal: sim.balls[e.ball] && sim.balls[e.ball].kind === 0 });
      }
      for (let i = cracksBefore; i < sim.fractureLog.length; i++) this.audioEvents.push({ type: 'crack', mag: Math.min(1, sim.fractureLog[i].c * 0.6) });
    }

    render() {
      const d = G.device, sim = this.sim, t = this.targets, R = G.R;
      R.setObj(0, null, [1, 1, 1], 0, 0.7, 0, 0);
      for (const b of sim.bodies) R.setObj(1 + b.index, null, b.color, 0, 0.08, 0, 0, b.def.density || 14);
      R.flushObjs();
      G.updateGlobals(t.w, t.h);
      const enc = d.createCommandEncoder();
      {
        const p = enc.beginComputePass();
        p.setBindGroup(0, sim.bgA); p.setPipeline(sim.p.normals); p.dispatchWorkgroups(Math.ceil(sim.nodeCount / 64));
        p.end();
      }
      // 阴影：不透明物体
      {
        const p = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: R.shadowOView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
        p.setPipeline(R.pBallShadow); p.setBindGroup(0, R.bg0s); p.setBindGroup(1, this.bgBall);
        p.setVertexBuffer(0, R.sphere.vb); p.setIndexBuffer(R.sphere.ib, 'uint32');
        p.drawIndexed(R.sphere.count, Math.max(1, sim.balls.length));
        p.end();
      }
      // 阴影：果冻（背面入图 + 颜色）
      {
        const p = enc.beginRenderPass({
          colorAttachments: [{ view: R.shadowJCView, clearValue: [1, 1, 1, 1], loadOp: 'clear', storeOp: 'store' }],
          depthStencilAttachment: { view: R.shadowJView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        p.setPipeline(this.pJellyShadow); p.setBindGroup(0, R.bg0s); p.setBindGroup(1, this.bgNodes);
        p.setIndexBuffer(sim.bSurfIdx, 'uint32');
        for (const r of sim.drawRanges) { p.setBindGroup(2, R.bgObj, [(1 + r.body) * R.OBJ_STRIDE]); p.drawIndexed(r.count, 1, r.first, 0); }
        p.end();
      }
      // 不透明场景
      {
        const p = enc.beginRenderPass({
          colorAttachments: [{ view: t.sceneColorV, clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }],
          depthStencilAttachment: { view: t.sceneDepthV, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        R.drawBackdrop(p);
        R.drawPlatform(p);
        p.setPipeline(R.pBall); p.setBindGroup(0, R.bg0); p.setBindGroup(1, this.bgBall); p.setBindGroup(2, R.bgCaustDummy);
        p.setVertexBuffer(0, R.sphere.vb); p.setIndexBuffer(R.sphere.ib, 'uint32');
        p.drawIndexed(R.sphere.count, Math.max(1, sim.balls.length));
        p.end();
      }
      enc.copyTextureToTexture({ texture: t.sceneDepth }, { texture: t.jellyDepth }, [t.w, t.h, 1]);
      // 果冻厚度（加法混合：出射面深度 - 入射面深度）
      {
        const p = enc.beginRenderPass({ colorAttachments: [{ view: t.thickV, clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }] });
        p.setPipeline(this.pJellyThick); p.setBindGroup(0, R.bg0s); p.setBindGroup(1, this.bgNodes);
        p.setIndexBuffer(sim.bSurfIdx, 'uint32');
        p.drawIndexed(sim.surfTriCount * 3);
        p.end();
      }
      // 果冻正面
      enc.copyTextureToTexture({ texture: t.sceneColor }, { texture: t.compColor }, [t.w, t.h, 1]);
      {
        const p = enc.beginRenderPass({
          colorAttachments: [{ view: t.compColorV, loadOp: 'load', storeOp: 'store' }],
          depthStencilAttachment: { view: t.jellyDepthV, depthLoadOp: 'load', depthStoreOp: 'store' },
        });
        p.setPipeline(this.pJelly); p.setBindGroup(0, R.bg0); p.setBindGroup(1, this.bgNodes); p.setBindGroup(3, t.bgJ);
        p.setIndexBuffer(sim.bSurfIdx, 'uint32');
        for (const r of sim.drawRanges) { p.setBindGroup(2, R.bgObj, [(1 + r.body) * R.OBJ_STRIDE]); p.drawIndexed(r.count, 1, r.first, 0); }
        p.end();
      }
      R.post(enc, t.compColorV, t.w, t.h);
      d.queue.submit([enc.finish()]);
    }
  }
  G.JellyScene = JellyScene;
})();
