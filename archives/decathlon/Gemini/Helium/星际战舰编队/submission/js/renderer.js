(function (root) {
  'use strict';

  const App = (root.StarshipApp = root.StarshipApp || {});
  const S = App.Shaders;
  const { m4Identity, m4Mul, m4Perspective, m4Ortho, m4LookAt, m4Invert, m4ComposeTRS, m4FromBasis, v3Norm, v3Cross, v3Sub, v3Add, v3Scale, clamp } = App.Math;
  const { uploadMeshPair } = App.Voxel;

  function compileShader(gl, type, src, label) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(`Shader error [${label}]: ${gl.getShaderInfoLog(sh)}`);
    }
    return sh;
  }

  function createProgram(gl, vs, fs, label) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vs, label + '.vs'));
    gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fs, label + '.fs'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`Link error [${label}]: ${gl.getProgramInfoLog(p)}`);
    }
    const unis = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      const name = info.name.replace(/\[0\]$/, '');
      unis[name] = gl.getUniformLocation(p, name);
    }
    return { program: p, u: unis };
  }

  function buildCylinderMesh(gl, segs, rings) {
    const pos = [], uv = [], idx = [];
    for (let r = 0; r <= rings; r++) {
      const v = r / rings;
      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        const a = u * Math.PI * 2;
        pos.push(Math.cos(a), Math.sin(a), v);
        uv.push(u, v);
      }
    }
    const stride = segs + 1;
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const i0 = r * stride + s;
        idx.push(i0, i0 + 1, i0 + stride, i0 + 1, i0 + stride + 1, i0 + stride);
      }
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const bPos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bPos);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const bUV = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bUV);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    const ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: idx.length };
  }

  function buildSphereMesh(gl, segs, rings) {
    const pos = [], norm = [], idx = [];
    for (let r = 0; r <= rings; r++) {
      const phi = (r / rings) * Math.PI;
      const sy = Math.cos(phi), sr = Math.sin(phi);
      for (let s = 0; s <= segs; s++) {
        const th = (s / segs) * Math.PI * 2;
        const x = Math.cos(th) * sr;
        const y = sy;
        const z = Math.sin(th) * sr;
        pos.push(x, y, z);
        norm.push(x, y, z);
      }
    }
    const stride = segs + 1;
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const i0 = r * stride + s;
        idx.push(i0, i0 + stride, i0 + 1, i0 + 1, i0 + stride, i0 + stride + 1);
      }
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const bp = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bp);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const bn = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bn);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(norm), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    const ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: idx.length };
  }

  class StarshipRenderer {
    constructor(canvas, assets) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl2', {
        antialias: false, // MSAA handled via RGBA16F HDR FBO!
        alpha: false,
        depth: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance'
      });
      if (!gl) throw new Error('WebGL 2 is required.');
      this.gl = gl;
      this.assets = assets;

      // Enable float color buffers for HDR + Bloom!
      this.hasColorFloat = !!gl.getExtension('EXT_color_buffer_float');
      this.hasFloatLinear = !!gl.getExtension('OES_texture_float_linear');
      this.maxSamples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
      this.hdrInternal = this.hasColorFloat ? gl.RGBA16F : gl.RGBA8;
      this.hdrType = this.hasColorFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;

      // Compile programs
      this.progVoxel = createProgram(gl, S.voxelVert, S.voxelFrag, 'voxel');
      this.progShadow = createProgram(gl, S.shadowVert, S.shadowFrag, 'shadow');
      this.progSky = createProgram(gl, S.skyVert, S.skyFrag, 'sky');
      this.progPlume = createProgram(gl, S.plumeVert, S.plumeFrag, 'plume');
      this.progBeam = createProgram(gl, S.beamVert, S.beamFrag, 'beam');
      this.progShield = createProgram(gl, S.shieldVert, S.shieldFrag, 'shield');
      this.progTrail = createProgram(gl, S.trailVert, S.trailFrag, 'trail');
      this.progSprite = createProgram(gl, S.spriteVert, S.spriteFrag, 'sprite');
      this.progLine = createProgram(gl, S.lineVert, S.lineFrag, 'line');
      this.progBloomExt = createProgram(gl, S.quadVert, S.bloomExtractFrag, 'bloomExt');
      this.progBlur = createProgram(gl, S.quadVert, S.blurFrag, 'blur');
      this.progComp = createProgram(gl, S.quadVert, S.compositeFrag, 'composite');

      // Upload unified palette texture
      this.paletteTex = App.Palette.createPaletteTexture(gl);

      // Upload shared procedural geometries
      this.cylMesh = buildCylinderMesh(gl, 24, 12);
      this.sphereMesh = buildSphereMesh(gl, 32, 22);
      this.emptyVAO = gl.createVertexArray();

      // Dynamic Instanced Billboard Sprite buffer (up to 6000 particles/flares/dust!)
      this.maxSprites = 6000;
      this._initSpriteBuffer();
      // Dynamic Trail Ribbon buffer (for curved missile vapor wakes!)
      this.maxTrailVerts = 12000;
      this._initTrailBuffer();
      // Dynamic Line buffer (for 3D Bridge Fleet Hologram!)
      this.maxLineVerts = 8000;
      this._initLineBuffer();

      // Upload all Voxel meshes to GPU
      this._uploadAllAssets(assets);

      // Setup Shadow Map FBO (2048 x 2048)
      this._initShadowMap(2048);

      // Scratch matrices / uniform arrays
      this.proj = m4Identity();
      this.view = m4Identity();
      this.viewProj = m4Identity();
      this.invViewProj = m4Identity();
      this.lightVP = m4Identity();
      this.tmpMat = m4Identity();
      this.tmpMat2 = m4Identity();
      this.lightPosRadFlat = new Float32Array(20 * 4);
      this.lightColFlat = new Float32Array(20 * 4);
      this.chanBoost = new Float32Array([1, 1, 1, 1, 1, 0]);

      this.width = 0;
      this.height = 0;
      this.sceneFBO = null;
      this.bloomFBOs = [];
      this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
    }

    _initSpriteBuffer() {
      const gl = this.gl;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const quad = new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]);
      const qbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, qbo);
      gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      this.spriteData = new Float32Array(this.maxSprites * 12); // posSize(4), velStretch(4), color(4)
      this.spriteVBO = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteVBO);
      gl.bufferData(gl.ARRAY_BUFFER, this.spriteData.byteLength, gl.DYNAMIC_DRAW);

      const stride = 12 * 4;
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
      gl.vertexAttribDivisor(1, 1);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
      gl.vertexAttribDivisor(2, 1);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 32);
      gl.vertexAttribDivisor(3, 1);

      gl.bindVertexArray(null);
      this.spriteVAO = vao;
    }

    _initTrailBuffer() {
      const gl = this.gl;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      this.trailData = new Float32Array(this.maxTrailVerts * 9); // pos(3), uv(2), color(4)
      this.trailVBO = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.trailVBO);
      gl.bufferData(gl.ARRAY_BUFFER, this.trailData.byteLength, gl.DYNAMIC_DRAW);
      const stride = 9 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 20);
      gl.bindVertexArray(null);
      this.trailVAO = vao;
    }

    _initLineBuffer() {
      const gl = this.gl;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      this.lineData = new Float32Array(this.maxLineVerts * 7); // pos(3), col(4)
      this.lineVBO = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineVBO);
      gl.bufferData(gl.ARRAY_BUFFER, this.lineData.byteLength, gl.DYNAMIC_DRAW);
      const stride = 7 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 12);
      gl.bindVertexArray(null);
      this.lineVAO = vao;
    }

    _uploadAllAssets(a) {
      const gl = this.gl;
      this.gpu = {
        flagship: uploadMeshPair(gl, a.flagship.meshData),
        pulseBaseHull: uploadMeshPair(gl, a.pulseHull.baseMesh),
        pulseHeadHull: uploadMeshPair(gl, a.pulseHull.headMesh),
        pulseBaseFloat: uploadMeshPair(gl, a.pulseFloat.baseMesh),
        pulseHeadFloat: uploadMeshPair(gl, a.pulseFloat.headMesh),
        closeEscort: uploadMeshPair(gl, a.closeEscort.meshData),
        ciwsTurret: uploadMeshPair(gl, a.ciwsTurret.meshData),
        forwardEscort: uploadMeshPair(gl, a.forwardEscort.meshData),
        missile: uploadMeshPair(gl, a.missile.meshData),
        shuttle: uploadMeshPair(gl, a.shuttle.meshData),
        heroAsteroids: a.heroAsteroids.map(ha => ha.chunks.map(c => ({
          gpu: uploadMeshPair(gl, c.meshData),
          centroid: c.centroid,
          dir: c.dir,
          spin: c.spin,
          mass: c.mass,
          group: c.group
        }))),
        ambientAsteroids: a.ambientAsteroids.map(aa => uploadMeshPair(gl, aa.meshData)),
        debris: a.debris.map(d => uploadMeshPair(gl, d.meshData)),
        bridge: uploadMeshPair(gl, a.bridge.meshData),
        atrium: uploadMeshPair(gl, a.atrium.atriumMesh),
        atriumCore: uploadMeshPair(gl, a.atrium.coreMesh),
        atriumRings: a.atrium.rings.map(r => uploadMeshPair(gl, r.meshData)),
        hangar: uploadMeshPair(gl, a.hangar.hangarMesh),
        hangarArm: uploadMeshPair(gl, a.hangar.armMesh),
        corridor: uploadMeshPair(gl, a.corridor.corridorMesh),
        corridorSlug: uploadMeshPair(gl, a.corridor.slugMesh),
        corridorJaw: uploadMeshPair(gl, a.corridor.jawMesh)
      };
    }

    _initShadowMap(size) {
      const gl = this.gl;
      this.shadowSize = size;
      this.shadowTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      this.shadowFBO = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    _createColorTex(w, h) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, this.hdrInternal, w, h, 0, gl.RGBA, this.hdrType, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    }

    _disposeRenderTargets() {
      const gl = this.gl;
      if (this.msaaFBO) {
        gl.deleteFramebuffer(this.msaaFBO);
        gl.deleteRenderbuffer(this.msaaColor);
        gl.deleteRenderbuffer(this.msaaDepth);
        this.msaaFBO = null;
      }
      if (this.sceneFBO) {
        gl.deleteFramebuffer(this.sceneFBO);
        gl.deleteTexture(this.sceneTex);
        gl.deleteRenderbuffer(this.sceneDepth);
        this.sceneFBO = null;
      }
      for (const bf of this.bloomFBOs) {
        gl.deleteFramebuffer(bf.fboA);
        gl.deleteFramebuffer(bf.fboB);
        gl.deleteTexture(bf.texA);
        gl.deleteTexture(bf.texB);
      }
      this.bloomFBOs = [];
    }

    resize(w, h) {
      w = Math.max(64, Math.min(3840, Math.round(w)));
      h = Math.max(64, Math.min(2160, Math.round(h)));
      if (w === this.width && h === this.height) return;
      this.width = w;
      this.height = h;
      this.canvas.width = w;
      this.canvas.height = h;

      const gl = this.gl;
      this._disposeRenderTargets();

      // Resolve HDR target (non-multisample texture sampled by bloom & composite!)
      this.sceneTex = this._createColorTex(w, h);
      this.sceneDepth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.sceneDepth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      this.sceneFBO = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFBO);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.sceneTex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.sceneDepth);

      // Optional 4x MSAA HDR target!
      this.useMSAA = false;
      if (this.maxSamples >= 2) {
        const mf = gl.createFramebuffer();
        const mc = gl.createRenderbuffer();
        const md = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, mc);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.maxSamples, this.hdrInternal, w, h);
        gl.bindRenderbuffer(gl.RENDERBUFFER, md);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.maxSamples, gl.DEPTH_COMPONENT24, w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, mf);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, mc);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, md);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
          this.msaaFBO = mf;
          this.msaaColor = mc;
          this.msaaDepth = md;
          this.useMSAA = true;
        } else {
          gl.deleteFramebuffer(mf);
          gl.deleteRenderbuffer(mc);
          gl.deleteRenderbuffer(md);
        }
      }

      // 4-Level Bloom mip chain (1/2, 1/4, 1/8, 1/16)
      let bw = Math.max(16, w >> 1);
      let bh = Math.max(16, h >> 1);
      for (let i = 0; i < 4; i++) {
        const texA = this._createColorTex(bw, bh);
        const fboA = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboA);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texA, 0);
        const texB = this._createColorTex(bw, bh);
        const fboB = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboB);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texB, 0);
        this.bloomFBOs.push({ w: bw, h: bh, texA, fboA, texB, fboB });
        bw = Math.max(8, bw >> 1);
        bh = Math.max(8, bh >> 1);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    _setLights(lights) {
      const n = Math.min(20, lights.length);
      this.lightPosRadFlat.fill(0);
      this.lightColFlat.fill(0);
      for (let i = 0; i < n; i++) {
        const l = lights[i];
        this.lightPosRadFlat[i * 4 + 0] = l.pos[0];
        this.lightPosRadFlat[i * 4 + 1] = l.pos[1];
        this.lightPosRadFlat[i * 4 + 2] = l.pos[2];
        this.lightPosRadFlat[i * 4 + 3] = l.radius;
        this.lightColFlat[i * 4 + 0] = l.col[0];
        this.lightColFlat[i * 4 + 1] = l.col[1];
        this.lightColFlat[i * 4 + 2] = l.col[2];
        this.lightColFlat[i * 4 + 3] = 1;
      }
      const gl = this.gl;
      const u = this.progVoxel.u;
      gl.uniform1i(u.uNumLights, n);
      gl.uniform4fv(u.uLightPosRad, this.lightPosRadFlat);
      gl.uniform4fv(u.uLightCol, this.lightColFlat);
    }

    _drawVoxelMesh(mesh, modelMat, transparent, rockGlow, shieldWash) {
      if (!mesh) return;
      const part = transparent ? mesh.trans : mesh.opaque;
      if (!part) return;
      const gl = this.gl;
      const u = this.progVoxel.u;
      gl.uniformMatrix4fv(u.uModel, false, modelMat);
      gl.uniform1f(u.uRockGlow, rockGlow || 0);
      gl.uniform1f(u.uShieldWash, shieldWash || 0);
      gl.bindVertexArray(part.vao);
      gl.drawElements(gl.TRIANGLES, part.iCount, gl.UNSIGNED_INT, 0);
    }

    _drawShadowMesh(mesh, modelMat) {
      if (!mesh || !mesh.opaque) return;
      const gl = this.gl;
      gl.uniformMatrix4fv(this.progShadow.u.uModel, false, modelMat);
      gl.bindVertexArray(mesh.opaque.vao);
      gl.drawElements(gl.TRIANGLES, mesh.opaque.iCount, gl.UNSIGNED_INT, 0);
    }

    _orientAlong(p0, p1, out) {
      const fwd = v3Norm(v3Sub(p1, p0));
      const upRef = Math.abs(fwd[1]) > 0.92 ? [1, 0, 0] : [0, 1, 0];
      const right = v3Norm(v3Cross(upRef, fwd));
      const up = v3Cross(fwd, right);
      return m4FromBasis(p0, right, up, fwd, 1, out);
    }

    _setupCamera(cam) {
      const aspect = this.width / this.height;
      m4Perspective(cam.fov, aspect, cam.near || 1.2, cam.far || 18000, this.proj);
      m4LookAt(cam.pos, cam.target, cam.up || [0, 1, 0], this.view);
      m4Mul(this.proj, this.view, this.viewProj);
      m4Invert(this.viewProj, this.invViewProj);

      // Extract camera basis for billboarding
      this.camRight = [this.view[0], this.view[4], this.view[8]];
      this.camUp = [this.view[1], this.view[5], this.view[9]];
      this.camPos = cam.pos;
    }

    _drawSprites(list, mode, additive) {
      if (!list || list.length === 0) return;
      const gl = this.gl;
      const n = Math.min(this.maxSprites, list.length);
      for (let i = 0; i < n; i++) {
        const s = list[i];
        const o = i * 12;
        this.spriteData[o + 0] = s.pos[0];
        this.spriteData[o + 1] = s.pos[1];
        this.spriteData[o + 2] = s.pos[2];
        this.spriteData[o + 3] = s.size;
        this.spriteData[o + 4] = s.dir ? s.dir[0] : 0;
        this.spriteData[o + 5] = s.dir ? s.dir[1] : 1;
        this.spriteData[o + 6] = s.dir ? s.dir[2] : 0;
        this.spriteData[o + 7] = s.stretch || 0;
        this.spriteData[o + 8] = s.col[0];
        this.spriteData[o + 9] = s.col[1];
        this.spriteData[o + 10] = s.col[2];
        this.spriteData[o + 11] = s.col[3];
      }
      gl.useProgram(this.progSprite.program);
      const u = this.progSprite.u;
      gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
      gl.uniform3fv(u.uCamRight, this.camRight);
      gl.uniform3fv(u.uCamUp, this.camUp);
      gl.uniform3fv(u.uCamPos, this.camPos);
      gl.uniform1f(u.uMode, mode || 0);

      gl.enable(gl.BLEND);
      if (additive) gl.blendFunc(gl.ONE, gl.ONE);
      else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);

      gl.bindVertexArray(this.spriteVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteVBO);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spriteData.subarray(0, n * 12));
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
      gl.depthMask(true);
    }

    _drawTrails(ribbons) {
      if (!ribbons || ribbons.length === 0) return;
      const gl = this.gl;
      let vIdx = 0;
      const camPos = this.camPos;
      for (const rib of ribbons) {
        const pts = rib.points;
        if (pts.length < 2) continue;
        // Precompute continuous parallel-smoothed side normal along ribbon so curves never twist/pinch,
        // even when a missile flies nearly straight toward/away from the camera!
        const sides = new Array(pts.length);
        let prevSide = null;
        for (let i = 0; i < pts.length; i++) {
          const pA = pts[Math.max(0, i - 1)].pos;
          const pB = pts[Math.min(pts.length - 1, i + 1)].pos;
          const dir = v3Norm(v3Sub(pB, pA));
          const viewD = v3Norm(v3Sub(camPos, pts[i].pos));
          let s = v3Cross(dir, viewD);
          const sl = Math.hypot(s[0], s[1], s[2]);
          let fb = v3Cross(dir, this.camUp);
          const fbl = Math.hypot(fb[0], fb[1], fb[2]);
          fb = fbl > 1e-3 ? [fb[0] / fbl, fb[1] / fbl, fb[2] / fbl] : this.camRight;
          if (sl > 1e-4) {
            const sn = [s[0] / sl, s[1] / sl, s[2] / sl];
            // Smoothly blend away from ill-conditioned collinear cross(dir, viewD) when sl < 0.28!
            const blend = Math.max(0, Math.min(1, (sl - 0.08) / 0.20));
            const sFlip = (sn[0] * fb[0] + sn[1] * fb[1] + sn[2] * fb[2]) < 0 ? [-sn[0], -sn[1], -sn[2]] : sn;
            s = v3Norm([
              fb[0] * (1 - blend) + sFlip[0] * blend,
              fb[1] * (1 - blend) + sFlip[1] * blend,
              fb[2] * (1 - blend) + sFlip[2] * blend
            ]);
          } else {
            s = prevSide || fb;
          }
          if (prevSide && (s[0] * prevSide[0] + s[1] * prevSide[1] + s[2] * prevSide[2]) < 0) {
            s = [-s[0], -s[1], -s[2]];
          }
          if (prevSide) {
            s = v3Norm([
              prevSide[0] * 0.55 + s[0] * 0.45,
              prevSide[1] * 0.55 + s[1] * 0.45,
              prevSide[2] * 0.55 + s[2] * 0.45
            ]);
          }
          sides[i] = s;
          prevSide = s;
        }
        const maxSeg = pts.length - 1;
        for (let i = 0; i < maxSeg; i++) {
          if (vIdx + 6 >= this.maxTrailVerts) break;
          const p0 = pts[i], p1 = pts[i + 1];
          const t0 = i / maxSeg, t1 = (i + 1) / maxSeg;
          const s0 = sides[i], s1 = sides[i + 1];
          const w0 = p0.w, w1 = p1.w;

          const a0 = [p0.pos[0] - s0[0] * w0, p0.pos[1] - s0[1] * w0, p0.pos[2] - s0[2] * w0];
          const b0 = [p0.pos[0] + s0[0] * w0, p0.pos[1] + s0[1] * w0, p0.pos[2] + s0[2] * w0];
          const a1 = [p1.pos[0] - s1[0] * w1, p1.pos[1] - s1[1] * w1, p1.pos[2] - s1[2] * w1];
          const b1 = [p1.pos[0] + s1[0] * w1, p1.pos[1] + s1[1] * w1, p1.pos[2] + s1[2] * w1];

          const verts = [
            [a0, -1, t0, p0.col], [b0, 1, t0, p0.col], [b1, 1, t1, p1.col],
            [a0, -1, t0, p0.col], [b1, 1, t1, p1.col], [a1, -1, t1, p1.col]
          ];
          for (let k = 0; k < 6; k++) {
            const o = (vIdx++) * 9;
            const vv = verts[k];
            this.trailData[o + 0] = vv[0][0];
            this.trailData[o + 1] = vv[0][1];
            this.trailData[o + 2] = vv[0][2];
            this.trailData[o + 3] = vv[1];
            this.trailData[o + 4] = vv[2];
            this.trailData[o + 5] = vv[3][0];
            this.trailData[o + 6] = vv[3][1];
            this.trailData[o + 7] = vv[3][2];
            this.trailData[o + 8] = vv[3][3];
          }
        }
      }
      if (vIdx === 0) return;

      gl.useProgram(this.progTrail.program);
      gl.uniformMatrix4fv(this.progTrail.u.uViewProj, false, this.viewProj);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);

      gl.bindVertexArray(this.trailVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.trailVBO);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.trailData.subarray(0, vIdx * 9));
      gl.drawArrays(gl.TRIANGLES, 0, vIdx);

      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
    }

    _drawLines(segs, modelMat) {
      if (!segs || segs.length === 0) return;
      const gl = this.gl;
      const n = Math.min(this.maxLineVerts, segs.length * 2);
      let vIdx = 0;
      for (let i = 0; i < segs.length && vIdx + 1 < this.maxLineVerts; i++) {
        const s = segs[i];
        let o = (vIdx++) * 7;
        this.lineData[o + 0] = s.p0[0]; this.lineData[o + 1] = s.p0[1]; this.lineData[o + 2] = s.p0[2];
        this.lineData[o + 3] = s.c0[0]; this.lineData[o + 4] = s.c0[1]; this.lineData[o + 5] = s.c0[2]; this.lineData[o + 6] = s.c0[3];
        o = (vIdx++) * 7;
        this.lineData[o + 0] = s.p1[0]; this.lineData[o + 1] = s.p1[1]; this.lineData[o + 2] = s.p1[2];
        this.lineData[o + 3] = s.c1[0]; this.lineData[o + 4] = s.c1[1]; this.lineData[o + 5] = s.c1[2]; this.lineData[o + 6] = s.c1[3];
      }
      gl.useProgram(this.progLine.program);
      gl.uniformMatrix4fv(this.progLine.u.uModel, false, modelMat);
      gl.uniformMatrix4fv(this.progLine.u.uViewProj, false, this.viewProj);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.bindVertexArray(this.lineVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineVBO);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.lineData.subarray(0, vIdx * 7));
      gl.drawArrays(gl.LINES, 0, vIdx);
      gl.depthMask(true);
    }

    _drawPlume(worldOrigin, shipMat, localRadius, localLen, boost, power, time) {
      const gl = this.gl;
      const m = this.tmpMat2;
      // Copy ship rotation & apply origin offset
      m.set(shipMat);
      m[12] = worldOrigin[0];
      m[13] = worldOrigin[1];
      m[14] = worldOrigin[2];

      gl.useProgram(this.progPlume.program);
      const u = this.progPlume.u;
      gl.uniformMatrix4fv(u.uModel, false, m);
      gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
      gl.uniform3fv(u.uCamPos, this.camPos);
      gl.uniform1f(u.uRadius, localRadius * (0.94 + 0.14 * boost));
      gl.uniform1f(u.uLength, localLen * (0.85 + 0.95 * boost));
      gl.uniform1f(u.uBoost, boost);
      gl.uniform1f(u.uPower, power);
      gl.uniform1f(u.uTime, time);

      gl.bindVertexArray(this.cylMesh.vao);
      gl.uniform1f(u.uLayer, 1.0);
      gl.drawElements(gl.TRIANGLES, this.cylMesh.count, gl.UNSIGNED_SHORT, 0);
      gl.uniform1f(u.uLayer, 0.0);
      gl.uniform1f(u.uRadius, localRadius * 0.56 * (0.92 + 0.18 * boost));
      gl.uniform1f(u.uLength, localLen * 0.72 * (0.88 + 0.92 * boost));
      gl.drawElements(gl.TRIANGLES, this.cylMesh.count, gl.UNSIGNED_SHORT, 0);
    }

    _drawBeam(p0, p1, radius, intensity, time) {
      if (intensity <= 0.005) return;
      const gl = this.gl;
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
      const m = this._orientAlong(p0, p1, this.tmpMat2);

      gl.useProgram(this.progBeam.program);
      const u = this.progBeam.u;
      gl.uniformMatrix4fv(u.uModel, false, m);
      gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
      gl.uniform3fv(u.uCamPos, this.camPos);
      gl.uniform1f(u.uLength, len);
      gl.uniform1f(u.uTime, time);
      gl.uniform1f(u.uIntensity, intensity);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);

      gl.bindVertexArray(this.cylMesh.vao);
      // Outer helical golden aura sheath (tightened so fractured voxel silhouette stays razor clear!)
      gl.uniform1f(u.uLayer, 1.0);
      gl.uniform1f(u.uRadius, radius * 1.88);
      gl.drawElements(gl.TRIANGLES, this.cylMesh.count, gl.UNSIGNED_SHORT, 0);
      // Inner incandescent white-amber core lance
      gl.uniform1f(u.uLayer, 0.0);
      gl.uniform1f(u.uRadius, radius * 0.78);
      gl.drawElements(gl.TRIANGLES, this.cylMesh.count, gl.UNSIGNED_SHORT, 0);

      gl.enable(gl.CULL_FACE);
      gl.depthMask(true);
    }

    _drawShield(modelMat, radii, expand, intensity, seed, time) {
      if (intensity <= 0.005 || expand <= 0.002) return;
      const gl = this.gl;
      gl.useProgram(this.progShield.program);
      const u = this.progShield.u;
      gl.uniformMatrix4fv(u.uModel, false, modelMat);
      gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
      gl.uniform3fv(u.uRadii, radii);
      gl.uniform3fv(u.uCamPos, this.camPos);
      gl.uniform1f(u.uExpand, expand);
      gl.uniform1f(u.uIntensity, intensity);
      gl.uniform1f(u.uTime, time);
      gl.uniform1f(u.uSeed, seed);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(this.sphereMesh.vao);
      gl.drawElements(gl.TRIANGLES, this.sphereMesh.count, gl.UNSIGNED_SHORT, 0);
      gl.enable(gl.CULL_FACE);
      gl.depthMask(true);
    }

    _bindVoxelProgram(cam, env, shadowEnabled, transparent) {
      const gl = this.gl;
      const p = this.progVoxel;
      gl.useProgram(p.program);
      const u = p.u;
      gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
      gl.uniformMatrix4fv(u.uLightVP, false, this.lightVP);
      gl.uniform3fv(u.uCamPos, cam.pos);
      gl.uniform3fv(u.uKeyDir, env.keyDir);
      gl.uniform3fv(u.uKeyColor, env.keyColor);
      gl.uniform3fv(u.uFillDir, env.fillDir);
      gl.uniform3fv(u.uFillColor, env.fillColor);
      gl.uniform3fv(u.uAmbTop, env.ambTop);
      gl.uniform3fv(u.uAmbBot, env.ambBot);
      gl.uniform3fv(u.uRimColor, env.rimColor);
      gl.uniform3fv(u.uFogColor, env.fogColor);
      gl.uniform1f(u.uFogDensity, env.fogDensity);
      gl.uniform1f(u.uTime, env.time);
      gl.uniform1fv(u.uChanBoost, this.chanBoost);
      gl.uniform1f(u.uShadowEnabled, shadowEnabled ? 1.0 : 0.0);
      gl.uniform1f(u.uIsTransparentPass, transparent ? 1.0 : 0.0);
      gl.uniform1f(u.uAmbientBoost, env.ambientBoost || 1.0);
      gl.uniform1f(u.uExposureScale, env.exposureScale || 1.0);
      gl.uniform1f(u.uScanOriginZ, env.scanOriginZ || 0.0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
      gl.uniform1i(u.uPalette, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
      gl.uniform1i(u.uShadowMap, 1);

      this._setLights(env.lights || []);
    }

    _renderExteriorCore(state, cam, skipFlagship) {
      const gl = this.gl;
      this._setupCamera(cam);

      const keyDir = state.env.keyDir;
      // 1. Directional Shadow Map Pass (only in main exterior shots, skip for window backgrounds!)
      let shadowOn = false;
      if (!skipFlagship) {
        shadowOn = true;
        const focus = state.shadowFocus || [0, 0, 80];
        const sRad = state.shadowRadius || 900;
        const lEye = [focus[0] + keyDir[0] * 1400, focus[1] + keyDir[1] * 1400, focus[2] + keyDir[2] * 1400];
        const lView = m4LookAt(lEye, focus, [0, 1, 0], this.tmpMat);
        const lProj = m4Ortho(-sRad, sRad, -sRad * 0.72, sRad * 0.72, 120, 3200, this.tmpMat2);
        m4Mul(lProj, lView, this.lightVP);

        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
        gl.viewport(0, 0, this.shadowSize, this.shadowSize);
        gl.depthMask(true);
        gl.colorMask(false, false, false, false);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        gl.useProgram(this.progShadow.program);
        gl.uniformMatrix4fv(this.progShadow.u.uLightVP, false, this.lightVP);

        this._drawShadowMesh(this.gpu.flagship, state.flagship.mat);
        for (const s of state.escorts) {
          if (s.shadow) {
            this._drawShadowMesh(s.type === 'close' ? this.gpu.closeEscort : this.gpu.forwardEscort, s.mat);
          }
        }
        for (const ast of state.heroAsteroids) {
          if (!ast.visible) continue;
          for (const ch of ast.chunks) {
            this._drawShadowMesh(this.gpu.heroAsteroids[ast.id][ch.idx].gpu, ch.mat);
          }
        }

        // Bind target HDR scene FBO back!
        gl.colorMask(true, true, true, true);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.useMSAA ? this.msaaFBO : this.sceneFBO);
        gl.viewport(0, 0, this.width, this.height);
      }

      // 2. Cosmic Sky Sphere (Gas Giant + Nebula + Sun + Stars!)
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this.progSky.program);
      gl.uniformMatrix4fv(this.progSky.u.uInvViewProj, false, this.invViewProj);
      gl.uniform3fv(this.progSky.u.uKeyDir, keyDir);
      gl.uniform1f(this.progSky.u.uTime, state.t);
      gl.uniform1f(this.progSky.u.uStarDrift, state.distance);
      gl.bindVertexArray(this.emptyVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 3. Opaque Voxel Geometry Pass
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);

      this.chanBoost[0] = 1.0;
      this.chanBoost[1] = state.amberBoost;
      this.chanBoost[2] = 0.85 + state.thrustBoost * 1.45;
      this.chanBoost[3] = 1.0;
      this.chanBoost[4] = 1.0;
      this.chanBoost[5] = 1.0;

      this._bindVoxelProgram(cam, state.env, shadowOn, false);

      if (!skipFlagship) {
        this._drawVoxelMesh(this.gpu.flagship, state.flagship.mat, false, 0, state.flagship.shieldWash);
        // Flagship Pulse Turrets (base + slewing head!)
        for (const pt of state.pulseTurrets) {
          this._drawVoxelMesh(pt.floating ? this.gpu.pulseBaseFloat : this.gpu.pulseBaseHull, pt.baseMat, false, 0, state.flagship.shieldWash);
          this._drawVoxelMesh(pt.floating ? this.gpu.pulseHeadFloat : this.gpu.pulseHeadHull, pt.headMat, false, 0, state.flagship.shieldWash);
        }
      }

      // All Escorts (16 close + 20 forward = 36 escorts!) + animated CIWS turrets!
      for (const s of state.escorts) {
        const mesh = s.type === 'close' ? this.gpu.closeEscort : this.gpu.forwardEscort;
        this._drawVoxelMesh(mesh, s.mat, false, 0, s.shieldWash);
        if (s.ciws) {
          for (const cm of s.ciws) {
            this._drawVoxelMesh(this.gpu.ciwsTurret, cm, false, 0, s.shieldWash);
          }
        }
      }

      // Active Shuttles
      for (const sh of state.shuttles) {
        this._drawVoxelMesh(this.gpu.shuttle, sh.mat, false, 0, 0);
      }

      // Active Voxel Missiles in flight!
      for (const m of state.missiles) {
        this._drawVoxelMesh(this.gpu.missile, m.mat, false, 0, 0);
      }

      // Hero Pre-Fractured Asteroids (with dynamic molten crack glow!)
      for (const ast of state.heroAsteroids) {
        if (!ast.visible) continue;
        const gChunks = this.gpu.heroAsteroids[ast.id];
        for (const ch of ast.chunks) {
          this._drawVoxelMesh(gChunks[ch.idx].gpu, ch.mat, false, ch.glow, 0);
        }
      }

      // Ambient Framing Asteroids
      for (const aa of state.ambientAsteroids) {
        if (!aa.visible) continue;
        this._drawVoxelMesh(this.gpu.ambientAsteroids[aa.proto], aa.mat, false, 0, 0);
      }

      // Flying / Streaking Voxel Debris Chunks!
      for (const db of state.debris) {
        this._drawVoxelMesh(this.gpu.debris[db.proto], db.mat, false, 0, 0);
      }

      // 4. Transparent Voxel Pass (canopies, glass viewports!)
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      this._bindVoxelProgram(cam, state.env, shadowOn, true);
      if (!skipFlagship) {
        this._drawVoxelMesh(this.gpu.flagship, state.flagship.mat, true, 0, state.flagship.shieldWash);
      }
      for (const s of state.escorts) {
        const mesh = s.type === 'close' ? this.gpu.closeEscort : this.gpu.forwardEscort;
        this._drawVoxelMesh(mesh, s.mat, true, 0, s.shieldWash);
      }
      for (const sh of state.shuttles) {
        this._drawVoxelMesh(this.gpu.shuttle, sh.mat, true, 0, 0);
      }

      // 5. Volumetric Thruster Plumes (Flagship + 36 Escorts + Shuttles!)
      if (!skipFlagship) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.depthMask(false);
        gl.disable(gl.CULL_FACE);
        for (const p of state.plumes) {
          this._drawPlume(p.pos, p.shipMat, p.radius, p.length, p.boost, p.power, state.t);
        }
        gl.enable(gl.CULL_FACE);
      } else {
        // Draw escort plumes even through Bridge/Hangar window!
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.depthMask(false);
        gl.disable(gl.CULL_FACE);
        for (const p of state.plumes) {
          if (p.isFlagship) continue;
          this._drawPlume(p.pos, p.shipMat, p.radius, p.length, p.boost, p.power, state.t);
        }
        gl.enable(gl.CULL_FACE);
      }

      // 6. Combat Weapon Beams, Ribbons & Particles
      if (!skipFlagship) {
        if (state.beam && state.beam.intensity > 0.005) {
          this._drawBeam(state.beam.p0, state.beam.p1, state.beam.radius, state.beam.intensity, state.t);
        }
        // Expanding volumetric energy shockwave rings (beam muzzle, Hero A split, Hero D rupture!)
        if (state.shockRings && state.shockRings.length > 0) {
          this._drawLines(state.shockRings, m4Identity(this.tmpMat));
        }
        this._drawTrails(state.trails);
        this._drawSprites(state.smoke, 1.0, false);
        this._drawSprites(state.sprites, 0.0, true);

        // 7. Fleet-Wide Energy Shields!
        if (state.flagship.shieldInt > 0.005) {
          this._drawShield(state.flagship.mat, [242, 152, 635], state.flagship.shieldExpand, state.flagship.shieldInt, 0.1, state.t);
        }
        for (const s of state.escorts) {
          if (s.shieldInt > 0.005) {
            const rad = s.type === 'close' ? [68, 44, 108] : [92, 34, 122];
            this._drawShield(s.mat, rad, s.shieldExpand, s.shieldInt, s.seed, state.t);
          }
        }
      } else {
        // Dust & shield residue visible outside window too!
        this._drawSprites(state.sprites, 0.0, true);
      }

      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    _renderInteriorCore(state, mode, cam) {
      const gl = this.gl;
      this._setupCamera(cam);

      const env = state.interiorEnv;
      // Optional LIVE exterior vista rendered BEHIND Bridge viewport or Hangar open bay exit!
      if (mode === 'bridge' || mode === 'hangar') {
        const extCam = state.windowExtCam;
        this._renderExteriorCore(state, extCam, true);
        // Clear ONLY depth (ensure depthMask is true!) so interior walls frame the live armada window cleanly!
        gl.depthMask(true);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        this._setupCamera(cam);
      } else {
        gl.depthMask(true);
        gl.clearColor(env.clearColor[0], env.clearColor[1], env.clearColor[2], 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      }

      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);

      this.chanBoost[0] = 1.0;
      this.chanBoost[1] = env.amberBoost || 1.15;
      this.chanBoost[2] = env.cyanBoost || 1.0;
      this.chanBoost[3] = 1.05;
      this.chanBoost[4] = 1.15;
      this.chanBoost[5] = 0.0;

      const idMat = m4Identity(this.tmpMat);
      this._bindVoxelProgram(cam, env, false, false);

      if (mode === 'bridge') {
        this._drawVoxelMesh(this.gpu.bridge, idMat, false, 0, 0);
        // Transparent floor trenches & floating holo frames
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        this._bindVoxelProgram(cam, env, false, true);
        this._drawVoxelMesh(this.gpu.bridge, idMat, true, 0, 0);
        gl.depthMask(true);
        // Animated 3D Holographic Fleet Projection above Command Dais!
        this._drawLines(state.holoLines, state.holoMat);
        this._drawSprites(state.interiorSprites, 0.0, true);
      } else if (mode === 'hangar') {
        this._drawVoxelMesh(this.gpu.hangar, idMat, false, 0, 0);
        // Parked & departing/returning 28-voxel shuttles inside the 384-voxel tunnel!
        for (const hs of state.hangarShuttles) {
          this._drawVoxelMesh(this.gpu.shuttle, hs.mat, false, 0, 0);
        }
        // Abstract articulated geometric gantry arms
        for (const am of state.hangarArms) {
          this._drawVoxelMesh(this.gpu.hangarArm, am, false, 0, 0);
        }
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        this._bindVoxelProgram(cam, env, false, true);
        for (const hs of state.hangarShuttles) {
          this._drawVoxelMesh(this.gpu.shuttle, hs.mat, true, 0, 0);
        }
        // Shuttle engine glow plumes inside hangar!
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.disable(gl.CULL_FACE);
        for (const hp of state.hangarPlumes) {
          this._drawPlume(hp.pos, hp.shipMat, hp.radius, hp.length, hp.boost, hp.power, state.t);
        }
        gl.enable(gl.CULL_FACE);
        this._drawSprites(state.interiorSprites, 0.0, true);
      } else if (mode === 'atrium') {
        this._drawVoxelMesh(this.gpu.atrium, idMat, false, 0, 0);
        this._drawVoxelMesh(this.gpu.atriumCore, state.atriumCoreMat, false, 0, 0);
        for (let i = 0; i < 3; i++) {
          this._drawVoxelMesh(this.gpu.atriumRings[i], state.atriumRingMats[i], false, 0, 0);
        }
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        this._bindVoxelProgram(cam, env, false, true);
        this._drawVoxelMesh(this.gpu.atriumCore, state.atriumCoreMat, true, 0, 0);
        this._drawSprites(state.interiorSprites, 0.0, true);
      } else if (mode === 'corridor') {
        this._drawVoxelMesh(this.gpu.corridor, idMat, false, 0, 0);
        for (const sm of state.corridorSlugs) {
          this._drawVoxelMesh(this.gpu.corridorSlug, sm, false, 0, 0);
        }
        for (const jm of state.corridorJaws) {
          this._drawVoxelMesh(this.gpu.corridorJaw, jm, false, 0, 0);
        }
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        this._bindVoxelProgram(cam, env, false, true);
        for (const sm of state.corridorSlugs) {
          this._drawVoxelMesh(this.gpu.corridorSlug, sm, true, 0, 0);
        }
        this._drawSprites(state.interiorSprites, 0.0, true);
      }

      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    render(state) {
      const gl = this.gl;

      // Bind main HDR target — ALWAYS restore depthMask & colorMask before clearing!
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.useMSAA ? this.msaaFBO : this.sceneFBO);
      gl.viewport(0, 0, this.width, this.height);
      gl.colorMask(true, true, true, true);
      gl.depthMask(true);
      gl.clearColor(0.01, 0.014, 0.028, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      if (state.mode === 'exterior') {
        this._renderExteriorCore(state, state.cam, false);
      } else {
        this._renderInteriorCore(state, state.mode, state.cam);
      }

      // Resolve MSAA -> readable HDR texture
      if (this.useMSAA) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaaFBO);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.sceneFBO);
        gl.blitFramebuffer(0, 0, this.width, this.height, 0, 0, this.width, this.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }

      // Multi-mip Separable HDR Bloom!
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(this.emptyVAO);

      // Extract bright highlights into bloom mip 0
      const b0 = this.bloomFBOs[0];
      gl.bindFramebuffer(gl.FRAMEBUFFER, b0.fboA);
      gl.viewport(0, 0, b0.w, b0.h);
      gl.useProgram(this.progBloomExt.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
      gl.uniform1i(this.progBloomExt.u.uTex, 0);
      gl.uniform1f(this.progBloomExt.u.uThreshold, state.bloomThreshold || 0.96);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Blur each mip level and downsample to next
      gl.useProgram(this.progBlur.program);
      gl.uniform1i(this.progBlur.u.uTex, 0);
      for (let i = 0; i < this.bloomFBOs.length; i++) {
        const cur = this.bloomFBOs[i];
        if (i > 0) {
          const prev = this.bloomFBOs[i - 1];
          gl.bindFramebuffer(gl.FRAMEBUFFER, cur.fboA);
          gl.viewport(0, 0, cur.w, cur.h);
          gl.bindTexture(gl.TEXTURE_2D, prev.texA);
          gl.uniform2f(this.progBlur.u.uDir, 1.0 / prev.w, 0.0);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        // Horizontal blur A -> B
        gl.bindFramebuffer(gl.FRAMEBUFFER, cur.fboB);
        gl.viewport(0, 0, cur.w, cur.h);
        gl.bindTexture(gl.TEXTURE_2D, cur.texA);
        gl.uniform2f(this.progBlur.u.uDir, 1.0 / cur.w, 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        // Vertical blur B -> A
        gl.bindFramebuffer(gl.FRAMEBUFFER, cur.fboA);
        gl.viewport(0, 0, cur.w, cur.h);
        gl.bindTexture(gl.TEXTURE_2D, cur.texB);
        gl.uniform2f(this.progBlur.u.uDir, 0.0, 1.0 / cur.h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }

      // Final ACES Filmic Composite to Screen Backbuffer!
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.width, this.height);
      gl.useProgram(this.progComp.program);
      const cu = this.progComp.u;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sceneTex); gl.uniform1i(cu.uScene, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.bloomFBOs[0].texA); gl.uniform1i(cu.uBloom1, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.bloomFBOs[1].texA); gl.uniform1i(cu.uBloom2, 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.bloomFBOs[2].texA); gl.uniform1i(cu.uBloom3, 3);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.bloomFBOs[3].texA); gl.uniform1i(cu.uBloom4, 4);
      gl.uniform1f(cu.uExposure, state.exposure || 1.08);
      gl.uniform1f(cu.uBloomStrength, state.bloomStrength || 0.44);
      gl.uniform1f(cu.uGrainSeed, (state.t * 60.0) % 100.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  App.Renderer = StarshipRenderer;
})(window);
