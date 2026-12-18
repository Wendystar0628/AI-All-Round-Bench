// renderer.js — frame graph: sky -> stars -> opaque voxels -> additive effects -> bloom -> composite
import { Program, VoxelMesh, FBO, FullscreenPass, mat4Perspective, mat4LookAt, mat4Multiply } from './glutil.js';
import * as SH from './shaders.js';
import { materialUniforms, MAT_COUNT } from './materials.js';

function makeCylinder(segments = 28) {
  // open cylinder along +Z, z in [0,1], radius 1
  const pos = [], idx = [];
  for (let i = 0; i <= segments; i++) {
    const a = i / segments * Math.PI * 2;
    const x = Math.cos(a), y = Math.sin(a);
    pos.push(x, y, 0, x, y, 1);
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
    idx.push(a, c, b, b, c, d);
  }
  return { pos: new Float32Array(pos), idx: new Uint16Array(idx) };
}

function makeSphere(seg = 32, rings = 20) {
  const pos = [], idx = [];
  for (let r = 0; r <= rings; r++) {
    const phi = r / rings * Math.PI;
    for (let s = 0; s <= seg; s++) {
      const th = s / seg * Math.PI * 2;
      pos.push(Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th));
    }
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) {
    const a = r * (seg + 1) + s, b = a + seg + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  return { pos: new Float32Array(pos), idx: new Uint16Array(idx) };
}

function simpleMesh(gl, geo) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, geo.pos, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: geo.idx.length };
}

// instanced attribute helper for shield/trail meshes
function instancedMesh(gl, geo, instAttribs) {
  // instAttribs: [{loc, size, offsetFloats}] with stride computed
  const stride = instAttribs.reduce((m, a) => Math.max(m, a.offset + a.size), 0) * 4;
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, geo.pos, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.idx, gl.STATIC_DRAW);
  const instVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
  gl.bufferData(gl.ARRAY_BUFFER, 64 * 1024 * stride, gl.DYNAMIC_DRAW);
  for (const a of instAttribs) {
    gl.enableVertexAttribArray(a.loc);
    gl.vertexAttribPointer(a.loc, a.size, gl.FLOAT, false, stride, a.offset * 4);
    gl.vertexAttribDivisor(a.loc, 1);
  }
  gl.bindVertexArray(null);
  return { vao, count: geo.idx.length, instVbo, stride };
}

export class Renderer {
  constructor(gl, canvas) {
    this.gl = gl;
    this.canvas = canvas;
    this.w = 0; this.h = 0;

    this.progVoxel = new Program(gl, SH.VOXEL_VS, SH.VOXEL_FS);
    this.progSky = new Program(gl, SH.FULLSCREEN_VS, SH.SKY_FS);
    this.progStar = new Program(gl, SH.STAR_VS, SH.STAR_FS);
    this.progBill = new Program(gl, SH.BILLBOARD_VS, SH.BILLBOARD_FS);
    this.progBeam = new Program(gl, SH.BEAM_VS, SH.BEAM_FS);
    this.progShield = new Program(gl, SH.SHIELD_VS, SH.SHIELD_FS);
    this.progTrail = new Program(gl, SH.TRAIL_VS, SH.TRAIL_FS);
    this.progBright = new Program(gl, SH.FULLSCREEN_VS, SH.BRIGHT_FS);
    this.progBlur = new Program(gl, SH.FULLSCREEN_VS, SH.BLUR_FS);
    this.progComp = new Program(gl, SH.FULLSCREEN_VS, SH.COMPOSITE_FS);

    this.quad = new FullscreenPass(gl);
    this.cylGeo = makeCylinder(28);
    this.sphereGeo = makeSphere(36, 24);
    this.beamMesh = simpleMesh(gl, this.cylGeo);
    this.shieldMesh = instancedMesh(gl, this.sphereGeo, [
      { loc: 1, size: 3, offset: 0 }, { loc: 2, size: 3, offset: 3 }, { loc: 3, size: 4, offset: 6 }
    ]);
    this.trailMesh = instancedMesh(gl, this.cylGeo, [
      { loc: 1, size: 3, offset: 0 }, { loc: 2, size: 4, offset: 3 }, { loc: 3, size: 4, offset: 7 }
    ]);

    // dynamic billboard buffer: pos(3) uv(2) color(4) mode(1) = 10 floats per vertex
    this.billCapacity = 60000; // verts
    this.billData = new Float32Array(this.billCapacity * 10);
    this.billVao = gl.createVertexArray();
    gl.bindVertexArray(this.billVao);
    this.billVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.billVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.billData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 40, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 20);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 40, 36);
    gl.bindVertexArray(null);

    // material uniforms
    const mu = materialUniforms();
    this.matColor = mu.color; this.matEmis = mu.emis; this.matParams = mu.params;

    // star field
    this._initStars();

    this.msaa = null;
    this.sceneFBO = null;
    this.bloomA = null; this.bloomB = null; this.bloomC = null; this.bloomD = null;
  }

  _initStars() {
    const gl = this.gl;
    const N = 9000;
    const data = new Float32Array(N * 7); // dir(3) size bright phase temp
    let seed = 12345;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < N; i++) {
      // uniform sphere with galactic band concentration
      let x, y, z, l;
      do {
        x = rnd() * 2 - 1; y = rnd() * 2 - 1; z = rnd() * 2 - 1;
        l = Math.hypot(x, y, z);
      } while (l > 1 || l < 0.01);
      x /= l; y /= l; z /= l;
      const bandN = [0.35, 0.82, 0.45];
      const bl = Math.hypot(...bandN);
      const dot = (x * bandN[0] + y * bandN[1] + z * bandN[2]) / bl;
      if (rnd() > 0.35 + 0.65 * Math.exp(-dot * dot * 6)) { i--; continue; }
      const bright = Math.pow(rnd(), 3.2);
      data[i * 7] = x; data[i * 7 + 1] = y; data[i * 7 + 2] = z;
      data[i * 7 + 3] = 1.0 + bright * 2.6;         // size
      data[i * 7 + 4] = 0.25 + bright * 1.1;        // brightness
      data[i * 7 + 5] = rnd();                       // phase
      data[i * 7 + 6] = rnd();                       // temperature
    }
    this.starCount = N;
    this.starVao = gl.createVertexArray();
    gl.bindVertexArray(this.starVao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.bindVertexArray(null);
  }

  resize(w, h) {
    const gl = this.gl;
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
    // scene target with MSAA attempt
    if (this.msaa) {
      gl.deleteFramebuffer(this.msaa.fb); gl.deleteRenderbuffer(this.msaa.color); gl.deleteRenderbuffer(this.msaa.depth);
    }
    if (this.sceneFBO) { gl.deleteFramebuffer(this.sceneFBO.fb); gl.deleteTexture(this.sceneFBO.tex); if (this.sceneFBO.depth) gl.deleteRenderbuffer(this.sceneFBO.depth); }
    this.msaa = null;
    try {
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      const color = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, color);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA16F, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
      const depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('incomplete');
      this.msaa = { fb, color, depth };
      this.sceneFBO = new FBO(gl, w, h, { float: true, depth: false });
      this.sceneFBO._float = true;
    } catch (e) {
      console.warn('MSAA off:', e.message);
      this.msaa = null;
      this.sceneFBO = new FBO(gl, w, h, { float: true, depth: true });
      this.sceneFBO._float = true;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1);
    const qw = Math.max(2, w >> 2), qh = Math.max(2, h >> 2);
    if (this.bloomA) { for (const f of [this.bloomA, this.bloomB, this.bloomC, this.bloomD]) { gl.deleteFramebuffer(f.fb); gl.deleteTexture(f.tex); } }
    this.bloomA = new FBO(gl, hw, hh, { float: true });
    this.bloomB = new FBO(gl, hw, hh, { float: true });
    this.bloomC = new FBO(gl, qw, qh, { float: true });
    this.bloomD = new FBO(gl, qw, qh, { float: true });
    for (const f of [this.bloomA, this.bloomB, this.bloomC, this.bloomD]) f._float = true;
  }

  _bindScene() {
    const gl = this.gl;
    if (this.msaa) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaa.fb);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFBO.fb);
    }
    gl.viewport(0, 0, this.w, this.h);
  }

  _resolveScene() {
    const gl = this.gl;
    if (this.msaa) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaa.fb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.sceneFBO.fb);
      gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    }
    return this.sceneFBO;
  }

  render(st) {
    const gl = this.gl;
    const { time } = st;
    // camera matrices
    const aspect = this.w / this.h;
    const proj = mat4Perspective(st.fov * Math.PI / 180, aspect, st.near || 1.0, st.far || 120000);
    const view = mat4LookAt(st.camPos, st.camTarget, st.camUp || [0, 1, 0]);
    const viewProj = mat4Multiply(proj, view);
    // camera basis for sky + billboards
    let fwd = [st.camTarget[0] - st.camPos[0], st.camTarget[1] - st.camPos[1], st.camTarget[2] - st.camPos[2]];
    let fl = Math.hypot(...fwd); fwd = fwd.map(v => v / fl);
    let right = [fwd[1] * (st.camUp || [0, 1, 0])[2] - fwd[2] * (st.camUp || [0, 1, 0])[1], fwd[2] * (st.camUp || [0, 1, 0])[0] - fwd[0] * (st.camUp || [0, 1, 0])[2], fwd[0] * (st.camUp || [0, 1, 0])[1] - fwd[1] * (st.camUp || [0, 1, 0])[0]];
    let rl = Math.hypot(...right); right = right.map(v => v / rl);
    const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
    this.camBasis = { fwd, right, up };

    this._bindScene();
    gl.clearColor(0.004, 0.007, 0.016, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    // ---- sky ----
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    this.progSky.use()
      .v3('uCamFwd', fwd).v3('uCamRight', right).v3('uCamUp', up)
      .f('uTanFov', Math.tan(st.fov * Math.PI / 360)).f('uAspect', aspect)
      .f('uTime', time)
      .v3('uSunDir', st.sunDir)
      .v3('uPlanetDir', st.planetDir || [0.6, 0.25, -0.75]);
    this.quad.draw(gl);
    // ---- stars ----
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.progStar.use().m4('uViewProj', viewProj).v3('uCamPos', st.camPos).f('uTime', time);
    gl.bindVertexArray(this.starVao);
    gl.drawArrays(gl.POINTS, 0, this.starCount);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    // ---- opaque voxels ----
    const P = this.progVoxel.use();
    P.m4('uViewProj', viewProj)
      .v3('uSunDir', st.sunDir).v3('uSunColor', st.sunColor)
      .v3('uAmbColor', st.ambColor).v3('uCamPos', st.camPos)
      .v3('uRimDir', st.rimDir || [0.55, 0.25, -0.8]).v3('uRimColor', st.rimColor || [0.22, 0.30, 0.48])
      .v4v('uMatColor', this.matColor).v4v('uMatEmis', this.matEmis).v4v('uMatParams', this.matParams)
      .f('uTime', time)
      .v3('uFogColor', st.fogColor).f('uFogDensity', st.fogDensity)
      .f('uEmisBoost', st.emisBoost || 1.0)
      .f('uPattern', st.pattern === undefined ? 1.0 : st.pattern);
    // point lights
    const plPos = new Float32Array(48), plCol = new Float32Array(48);
    const lights = st.pointLights || [];
    for (let i = 0; i < Math.min(lights.length, 12); i++) {
      const L = lights[i];
      plPos[i * 4] = L.pos[0]; plPos[i * 4 + 1] = L.pos[1]; plPos[i * 4 + 2] = L.pos[2]; plPos[i * 4 + 3] = L.radius;
      plCol[i * 4] = L.color[0]; plCol[i * 4 + 1] = L.color[1]; plCol[i * 4 + 2] = L.color[2]; plCol[i * 4 + 3] = L.intensity;
    }
    P.v4v('uPLPos', plPos).v4v('uPLColor', plCol).i('uPLCount', Math.min(lights.length, 12));
    const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    for (const d of st.voxelDraws) {
      if (d.instances) {
        P.i('uInstanced', 1);
        d.mesh.setInstances(gl, d.instances, d.count, 12);
        d.mesh.draw(gl, true);
      } else {
        P.i('uInstanced', 0);
        P.m4('uModel', d.model || identity);
        d.mesh.draw(gl, false);
      }
    }

    // ---- additive effects ----
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);

    // beams
    if (st.beams && st.beams.length) {
      const B = this.progBeam.use();
      B.m4('uViewProj', viewProj).v3('uCamPos', st.camPos).f('uFogDensity', st.fogDensity).f('uTime', time);
      gl.bindVertexArray(this.beamMesh.vao);
      for (const b of st.beams) {
        let dir = [b.end[0] - b.start[0], b.end[1] - b.start[1], b.end[2] - b.start[2]];
        const len = Math.hypot(...dir);
        if (len < 0.001) continue;
        dir = dir.map(v => v / len);
        let r = [dir[1] * 0 - dir[2] * 1, dir[2] * 0 - dir[0] * 0, dir[0] * 1 - dir[1] * 0];
        // right = normalize(cross(dir, up-ish))
        let upv = Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
        r = [dir[1] * upv[2] - dir[2] * upv[1], dir[2] * upv[0] - dir[0] * upv[2], dir[0] * upv[1] - dir[1] * upv[0]];
        const rln = Math.hypot(...r); r = r.map(v => v / rln);
        const u2 = [r[1] * dir[2] - r[2] * dir[1], r[2] * dir[0] - r[0] * dir[2], r[0] * dir[1] - r[1] * dir[0]];
        B.v3('uStart', b.start).v3('uEnd', b.end).f('uRadius', b.radius)
          .v3('uRight', r).v3('uUp', u2)
          .v3('uColorCore', b.colorCore || [1.0, 0.95, 0.85])
          .v3('uColorGlow', b.colorGlow || [1.0, 0.55, 0.2])
          .f('uIntensity', b.intensity).f('uFlow', b.flow || 6.0).f('uSeed', b.seed || 0);
        gl.drawElements(gl.TRIANGLES, this.beamMesh.count, gl.UNSIGNED_SHORT, 0);
      }
    }

    // shields (instanced)
    if (st.shields && st.shields.count > 0) {
      const S = this.progShield.use();
      S.m4('uViewProj', viewProj).v3('uCamPos', st.camPos).f('uTime', time).f('uFogDensity', st.fogDensity);
      gl.bindVertexArray(this.shieldMesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.shieldMesh.instVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, st.shields.data.subarray(0, st.shields.count * 10));
      gl.drawElementsInstanced(gl.TRIANGLES, this.shieldMesh.count, gl.UNSIGNED_SHORT, 0, st.shields.count);
    }

    // engine trails (instanced)
    if (st.trails && st.trails.count > 0) {
      const T = this.progTrail.use();
      T.m4('uViewProj', viewProj).v3('uCamPos', st.camPos).f('uTime', time).f('uFogDensity', st.fogDensity);
      gl.bindVertexArray(this.trailMesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.trailMesh.instVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, st.trails.data.subarray(0, st.trails.count * 11));
      gl.drawElementsInstanced(gl.TRIANGLES, this.trailMesh.count, gl.UNSIGNED_SHORT, 0, st.trails.count);
    }

    // billboards
    if (st.billboards && st.billboards.count > 0) {
      const B = this.progBill.use();
      B.m4('uViewProj', viewProj).v3('uCamPos', st.camPos).f('uFogDensity', st.fogDensity);
      gl.bindVertexArray(this.billVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.billVbo);
      const n = Math.min(st.billboards.count, this.billCapacity);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, st.billboards.data.subarray(0, n * 10));
      gl.drawArrays(gl.TRIANGLES, 0, n);
    }

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);

    // ---- resolve + bloom ----
    const scene = this._resolveScene();
    gl.disable(gl.DEPTH_TEST);
    // bright pass -> bloomA (half)
    this.bloomA.bind(gl);
    this.progBright.use().i('uTex', 0).f('uThreshold', st.bloomThreshold || 0.9).f('uKnee', 0.6);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, scene.tex);
    this.quad.draw(gl);
    // blur half: A -> B (h), B -> A (v)
    this.progBlur.use().i('uTex', 0);
    this.bloomB.bind(gl);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
    this.progBlur.v2('uDir', 1.4 / this.bloomA.w, 0);
    this.quad.draw(gl);
    this.bloomA.bind(gl);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomB.tex);
    this.progBlur.v2('uDir', 0, 1.4 / this.bloomA.h);
    this.quad.draw(gl);
    // downsample to quarter: A -> C, blur C -> D (h), D -> C (v)
    this.bloomC.bind(gl);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
    this.progBlur.v2('uDir', 0, 0);
    this.quad.draw(gl);
    this.bloomD.bind(gl);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomC.tex);
    this.progBlur.v2('uDir', 1.8 / this.bloomC.w, 0);
    this.quad.draw(gl);
    this.bloomC.bind(gl);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomD.tex);
    this.progBlur.v2('uDir', 0, 1.8 / this.bloomC.h);
    this.quad.draw(gl);
    // composite to canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    this.progComp.use()
      .i('uScene', 0).i('uBloom1', 1).i('uBloom2', 2)
      .f('uBloomStrength', st.bloomStrength === undefined ? 0.85 : st.bloomStrength)
      .f('uExposure', st.exposure || 1.0)
      .f('uTime', time);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, scene.tex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.bloomC.tex);
    this.quad.draw(gl);
    gl.activeTexture(gl.TEXTURE0);
  }
}

// Billboard builder: CPU-side quad emission facing the camera
export class Billboards {
  constructor(capacity = 60000) {
    this.capacity = capacity;
    this.data = new Float32Array(capacity * 10);
    this.count = 0; // verts
  }
  reset() { this.count = 0; }
  _vert(x, y, z, u, v, r, g, b, a, mode) {
    if (this.count >= this.capacity) return;
    const i = this.count * 10;
    const d = this.data;
    d[i] = x; d[i + 1] = y; d[i + 2] = z;
    d[i + 3] = u; d[i + 4] = v;
    d[i + 5] = r; d[i + 6] = g; d[i + 7] = b; d[i + 8] = a;
    d[i + 9] = mode;
    this.count++;
  }
  // camera-facing glow quad. mode: 0 radial, 1 soft disc, 3 ring, 4 spark
  glow(center, size, color, alpha, basis, mode = 0) {
    const [cx, cy, cz] = center;
    const [rx, ry, rz] = basis.right, [ux, uy, uz] = basis.up;
    const s = size;
    const c = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    for (const [u, v] of c) {
      this._vert(cx + (rx * u + ux * v) * s, cy + (ry * u + uy * v) * s, cz + (rz * u + uz * v) * s,
        u, v, color[0], color[1], color[2], alpha, mode);
    }
  }
  // streak quad from p0 to p1 with width, camera-facing (mode 2)
  streak(p0, p1, width, color, alpha, basis) {
    let dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return;
    dx /= len; dy /= len; dz /= len;
    const mx = (p0[0] + p1[0]) * 0.5, my = (p0[1] + p1[1]) * 0.5, mz = (p0[2] + p1[2]) * 0.5;
    let vx = basis.camPos[0] - mx, vy = basis.camPos[1] - my, vz = basis.camPos[2] - mz;
    const vl = Math.hypot(vx, vy, vz) || 1;
    let sx = dy * vz - dz * vy, sy = dz * vx - dx * vz, sz = dx * vy - dy * vx;
    let sl = Math.hypot(sx, sy, sz);
    if (sl < 0.08 * vl) {
      // nearly end-on: fall back to camera-right orthogonalized against dir
      const rx = basis.right[0], ry = basis.right[1], rz = basis.right[2];
      const d = rx * dx + ry * dy + rz * dz;
      sx = rx - dx * d; sy = ry - dy * d; sz = rz - dz * d;
      sl = Math.hypot(sx, sy, sz);
      if (sl < 1e-6) {
        const ux = basis.up[0], uy = basis.up[1], uz = basis.up[2];
        const d2 = ux * dx + uy * dy + uz * dz;
        sx = ux - dx * d2; sy = uy - dy * d2; sz = uz - dz * d2;
        sl = Math.hypot(sx, sy, sz);
      }
      if (sl < 1e-6) return;
    }
    sx /= sl; sy /= sl; sz /= sl;
    sx *= width; sy *= width; sz *= width;
    const quad = [
      [p0[0] - sx, p0[1] - sy, p0[2] - sz, -1, -1],
      [p0[0] + sx, p0[1] + sy, p0[2] + sz, -1, 1],
      [p1[0] + sx, p1[1] + sy, p1[2] + sz, 1, 1],
      [p0[0] - sx, p0[1] - sy, p0[2] - sz, -1, -1],
      [p1[0] + sx, p1[1] + sy, p1[2] + sz, 1, 1],
      [p1[0] - sx, p1[1] - sy, p1[2] - sz, 1, -1],
    ];
    for (const q of quad) this._vert(q[0], q[1], q[2], q[3], q[4], color[0], color[1], color[2], alpha, 2);
  }
  line(p0, p1, width, color, alpha, basis) { this.streak(p0, p1, width, color, alpha, basis); }
  // ribbon: like streak but rendered with mode 6 (no along-fade, continuous)
  ribbon(p0, p1, width, color, alpha, basis) {
    const start = this.count;
    this.streak(p0, p1, width, color, alpha, basis);
    // rewrite mode of the emitted verts to 6
    for (let i = start; i < this.count; i++) this.data[i * 10 + 9] = 6;
  }
}
