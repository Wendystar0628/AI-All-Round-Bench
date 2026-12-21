/* WebGL2 三维显示设备（宿主侧）。
 * 只负责按程序提交的数据绘制：场景资源（几何/材质/灯光/相机）与每一时刻的
 * 场景状态（部件位姿、损坏、相机、粒子）都由子系统程序经系统接口以副本提交。
 * 相同的提交得到相同的画面；设备不推进场景状态。 */
(function () {
  'use strict';

  const VS = `#version 300 es
  precision highp float;
  in vec3 aPos; in vec3 aNormal;
  uniform mat4 uProj, uView, uModel;
  out vec3 vNormal; out vec3 vWorld;
  void main(){
    vec4 w = uModel * vec4(aPos, 1.0);
    vWorld = w.xyz; vNormal = mat3(uModel) * aNormal;
    gl_Position = uProj * uView * w;
  }`;
  const FS = `#version 300 es
  precision highp float;
  in vec3 vNormal; in vec3 vWorld;
  uniform vec3 uColor; uniform float uMetal, uRough;
  uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uSky; uniform vec3 uGround;
  uniform vec3 uCamPos; uniform sampler2D uTex; uniform float uUseTex;
  uniform vec3 uFogColor; uniform float uFogNear, uFogFar;
  out vec4 outColor;
  void main(){
    vec3 base = uColor;
    if (uUseTex > 0.5) { base = texture(uTex, vec2(vWorld.x * 0.1 + 0.5, vWorld.y * 0.1)).rgb * base; }
    vec3 N = normalize(vNormal);
    float diff = max(dot(N, normalize(uSunDir)), 0.0);
    vec3 hemi = mix(uGround, uSky, N.y * 0.5 + 0.5) * 0.55;
    vec3 col = base * (hemi + uSunColor * diff);
    // 高光
    vec3 V = normalize(uCamPos - vWorld);
    vec3 H = normalize(normalize(uSunDir) + V);
    float spec = pow(max(dot(N, H), 0.0), mix(8.0, 64.0, 1.0 - uRough)) * mix(0.05, 0.6, uMetal);
    col += uSunColor * spec;
    float fog = clamp((length(uCamPos - vWorld) - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
    col = mix(col, uFogColor, fog);
    outColor = vec4(col, 1.0);
  }`;
  const VS_P = `#version 300 es
  precision highp float;
  in vec3 aPos;
  uniform mat4 uProj, uView;
  uniform vec3 uCenter; uniform float uSize;
  void main(){
    vec4 v = uView * vec4(uCenter, 1.0);
    v.xy += aPos.xy * uSize;
    gl_Position = uProj * v;
  }`;
  const FS_P = `#version 300 es
  precision highp float;
  uniform vec4 uColor;
  out vec4 outColor;
  void main(){ outColor = uColor; }`;

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(gl, vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  // 基础几何
  function boxGeo(w, h, d) {
    const x = w / 2, y = h / 2, z = d / 2;
    const pos = [], nor = [];
    const faces = [
      [[-x,-y,z],[x,-y,z],[x,y,z],[-x,y,z],[0,0,1]],
      [[x,-y,-z],[-x,-y,-z],[-x,y,-z],[x,y,-z],[0,0,-1]],
      [[x,-y,z],[x,-y,-z],[x,y,-z],[x,y,z],[1,0,0]],
      [[-x,-y,-z],[-x,-y,z],[-x,y,z],[-x,y,-z],[-1,0,0]],
      [[-x,y,z],[x,y,z],[x,y,-z],[-x,y,-z],[0,1,0]],
      [[-x,-y,-z],[x,-y,-z],[x,-y,z],[-x,-y,z],[0,-1,0]]
    ];
    for (const f of faces) {
      const [a,b,c,dd,n] = f;
      pos.push(...a,...b,...c, ...a,...c,...dd);
      for (let i = 0; i < 6; i++) nor.push(...n);
    }
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), count: pos.length / 3 };
  }
  function cylGeo(r, h, seg) {
    const pos = [], nor = [];
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const quad = [[c0*r,-h/2,s0*r],[c1*r,-h/2,s1*r],[c1*r,h/2,s1*r],[c0*r,-h/2,s0*r],[c1*r,h/2,s1*r],[c0*r,h/2,s0*r]];
      const nq = [[c0,0,s0],[c1,0,s1],[c1,0,s1],[c0,0,s0],[c1,0,s1],[c0,0,s0]];
      for (let k = 0; k < 6; k++) { pos.push(...quad[k]); nor.push(...nq[k]); }
      // 顶盖
      pos.push(0,h/2,0, c1*r,h/2,s1*r, c0*r,h/2,s0*r); nor.push(0,1,0, 0,1,0, 0,1,0);
    }
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), count: pos.length / 3 };
  }
  function planeGeo(w, h) {
    return { pos: new Float32Array([-w/2,-h/2,0, w/2,-h/2,0, w/2,h/2,0, -w/2,-h/2,0, w/2,h/2,0, -w/2,h/2,0]), nor: new Float32Array(18).fill(0).map((_,i)=> i%3===2?1:0), count: 6 };
  }
  function sphereGeo(r, seg) {
    const pos = [], nor = [];
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg * Math.PI, t1 = (i + 1) / seg * Math.PI;
      for (let j = 0; j < seg; j++) {
        const p0 = j / seg * Math.PI * 2, p1 = (j + 1) / seg * Math.PI * 2;
        const pt = (t, p) => [Math.sin(t) * Math.cos(p) * r, Math.cos(t) * r, Math.sin(t) * Math.sin(p) * r];
        const q = [pt(t0,p0), pt(t0,p1), pt(t1,p1), pt(t0,p0), pt(t1,p1), pt(t1,p0)];
        for (const v of q) { pos.push(...v); nor.push(v[0]/r, v[1]/r, v[2]/r); }
      }
    }
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), count: pos.length / 3 };
  }

  // 矩阵工具
  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0]);
  }
  function lookAt(eye, center, up) {
    let zx = eye[0]-center[0], zy = eye[1]-center[1], zz = eye[2]-center[2];
    let l = Math.hypot(zx,zy,zz); zx/=l; zy/=l; zz/=l;
    let xx = up[1]*zz-up[2]*zy, xy = up[2]*zx-up[0]*zz, xz = up[0]*zy-up[1]*zx;
    l = Math.hypot(xx,xy,xz); xx/=l; xy/=l; xz/=l;
    const yx = zy*xz-zz*xy, yy = zz*xx-zx*xz, yz = zx*xy-zy*xx;
    return new Float32Array([xx,yx,zx,0, xy,yy,zy,0, xz,yz,zz,0, -(xx*eye[0]+xy*eye[1]+xz*eye[2]), -(yx*eye[0]+yy*eye[1]+yz*eye[2]), -(zx*eye[0]+zy*eye[1]+zz*eye[2]), 1]);
  }
  function mul4(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let s = 0; for (let k = 0; k < 4; k++) s += a[k*4+r] * b[c*4+k];
      o[c*4+r] = s;
    }
    return o;
  }
  function trs(pos, rot, scale) {
    const [rx, ry, rz] = rot || [0,0,0];
    const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
    // R = Rz * Ry * Rx
    const m = new Float32Array(16);
    const r00 = cy*cz, r01 = cz*sx*sy - cx*sz, r02 = cx*cz*sy + sx*sz;
    const r10 = cy*sz, r11 = cx*cz + sx*sy*sz, r12 = cx*sy*sz - cz*sx;
    const r20 = -sy, r21 = cy*sx, r22 = cx*cy;
    const s = scale || [1,1,1];
    m[0]=r00*s[0]; m[1]=r10*s[0]; m[2]=r20*s[0]; m[3]=0;
    m[4]=r01*s[1]; m[5]=r11*s[1]; m[6]=r21*s[1]; m[7]=0;
    m[8]=r02*s[2]; m[9]=r12*s[2]; m[10]=r22*s[2]; m[11]=0;
    m[12]=pos[0]; m[13]=pos[1]; m[14]=pos[2]; m[15]=1;
    return m;
  }
  function hex(c) { const n = parseInt(c.slice(1), 16); return [((n>>16)&255)/255, ((n>>8)&255)/255, (n&255)/255]; }

  class GLScene {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
      this.gl = gl;
      this.resource = null;
      this.frame = null;
      this.meshes = {};   // static env meshes
      this.partMeshes = {};
      this.labelTex = {};
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
      canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this._initGL(); });
      this._initGL();
    }
    _initGL() {
      const gl = this.gl;
      if (!gl) return;
      this.prog = program(gl, VS, FS);
      this.progP = program(gl, VS_P, FS_P);
      this._buildBuffers();
      if (this.resource) this._buildResource();
    }
    _buildBuffers() {
      const gl = this.gl;
      this.quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,0, 1,-1,0, 1,1,0, -1,-1,0, 1,1,0, -1,1,0]), gl.STATIC_DRAW);
    }
    loadResource(scene) {
      this.resource = scene;
      if (this.gl) this._buildResource();
    }
    _buildResource() {
      const gl = this.gl, sc = this.resource;
      const env = sc.environment;
      // 地形
      const size = env.terrain.size, seg = env.terrain.seg;
      const pos = [], nor = [];
      const th = (x, z) => {
        let y = 0;
        for (const hh of env.terrain.hills) y += hh[0] * Math.sin(x * hh[2] + hh[1]) * Math.cos(z * hh[3] + hh[1] * 0.7);
        for (const f of env.terrain.flat) if (x >= f[0] && x <= f[2] && z >= f[1] && z <= f[3]) return 0;
        return y;
      };
      for (let i = 0; i < seg; i++) for (let j = 0; j < seg; j++) {
        const x0 = -size/2 + size * i / seg, z0 = -size/2 + size * j / seg;
        const x1 = -size/2 + size * (i+1) / seg, z1 = -size/2 + size * (j+1) / seg;
        const quad = [[x0, th(x0,z0), z0],[x1, th(x1,z0), z0],[x1, th(x1,z1), z1],[x0, th(x0,z0), z0],[x1, th(x1,z1), z1],[x0, th(x0,z1), z1]];
        for (const v of quad) { pos.push(...v); }
        for (let k = 0; k < 6; k++) {
          const a = quad[(k+1)%6], b = quad[(k+2)%6];
          // 法线 via cross
          const u = [a[0]-v0(quad,k)[0], a[1]-v0(quad,k)[1], a[2]-v0(quad,k)[2]];
          nor.push(0, 1, 0);
        }
        function v0(q, k) { return q[k]; }
      }
      this.terrain = this._mesh(pos, nor);
      // 停机坪
      this.pads = env.helipads.map(p => this._mesh(...(() => {
        const g = cylGeo(p.r, 0.2, 28); return [Array.from(g.pos), Array.from(g.nor)];
      })()));
      // 建筑
      this.buildings = env.buildings.map(b => this._mesh(...(() => { const g = boxGeo(b.w, b.h, b.d); return [Array.from(g.pos), Array.from(g.nor)]; })(), b));
      // 树
      this.trees = env.trees.map(t => {
        const trunk = cylGeo(0.25 * t.s, 2.4 * t.s, 6);
        const top = sphereGeo(1.8 * t.s, 6);
        return { trunk: this._mesh(Array.from(trunk.pos), Array.from(trunk.nor)), top: this._mesh(Array.from(top.pos), Array.from(top.nor)), x: t.x, z: t.z, y: th(t.x, t.z) };
      });
      // 草
      const gpos = [];
      for (let i = 0; i < env.grass.density; i++) {
        const x = (Math.random() - 0.5) * size * 0.9, z = (Math.random() - 0.5) * size * 0.9;
        const y = th(x, z);
        gpos.push(x, y, z, x + 0.1, y + 1.2, z, x, y, z + 0.1);
      }
      this.grass = this._mesh(gpos, new Array(gpos.length).fill(0).map((_, i) => i % 3 === 1 ? 1 : 0));
      // 直升机部件
      this.partMeshes = {};
      for (const id of Object.keys(sc.heli.parts)) {
        const p = sc.heli.parts[id];
        const g = p.geo;
        let geo;
        if (g.type === 'box') geo = boxGeo(...g.size);
        else if (g.type === 'cyl') geo = cylGeo(g.r, g.h, 12);
        else if (g.type === 'plane') geo = planeGeo(...g.size);
        else if (g.type === 'sphere') geo = sphereGeo(g.r || 1, 8);
        else if (g.type === 'rotor') {
          // 旋翼：若干叶片 box
          const bp = [], bn = [];
          for (let i = 0; i < g.blades; i++) {
            const a = i / g.blades * Math.PI * 2;
            const bg = boxGeo(g.len, g.h, g.w);
            const m = trs([Math.cos(a) * g.len / 2, 0, Math.sin(a) * g.len / 2], [0, -a, 0]);
            for (let k = 0; k < bg.count; k++) {
              const x = bg.pos[k*3], y = bg.pos[k*3+1], z = bg.pos[k*3+2];
              bp.push(m[0]*x+m[4]*y+m[8]*z+m[12], m[1]*x+m[5]*y+m[9]*z+m[13], m[2]*x+m[6]*y+m[10]*z+m[14]);
              bn.push(bg.nor[k*3], bg.nor[k*3+1], bg.nor[k*3+2]);
            }
          }
          geo = { pos: new Float32Array(bp), nor: new Float32Array(bn), count: bp.length / 3 };
        }
        this.partMeshes[id] = this._mesh(Array.from(geo.pos), Array.from(geo.nor));
        if (g.label) {
          const c = document.createElement('canvas'); c.width = 128; c.height = 80;
          const ctx = c.getContext('2d');
          ctx.fillStyle = g.color; ctx.fillRect(0, 0, 128, 80);
          ctx.fillStyle = g.labelColor || '#000';
          ctx.font = 'bold 56px sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(g.label, 64, 42);
          const tex = this.gl.createTexture();
          this.gl.bindTexture(this.gl.TEXTURE_2D, tex);
          this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RGBA, this.gl.RGBA, this.gl.UNSIGNED_BYTE, c);
          this.gl.texParameteri(this.gl.TEXTURE_2D, this.gl.TEXTURE_MIN_FILTER, this.gl.LINEAR);
          this.labelTex[id] = tex;
        }
      }
    }
    _mesh(posArr, norArr, opt) {
      const gl = this.gl;
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const inter = new Float32Array(posArr.length * 2);
      for (let i = 0; i < posArr.length / 3; i++) {
        inter[i*6] = posArr[i*3]; inter[i*6+1] = posArr[i*3+1]; inter[i*6+2] = posArr[i*3+2];
        inter[i*6+3] = norArr[i*3]; inter[i*6+4] = norArr[i*3+1]; inter[i*6+5] = norArr[i*3+2];
      }
      gl.bufferData(gl.ARRAY_BUFFER, inter, gl.STATIC_DRAW);
      return { vbo, count: posArr.length / 3, opt };
    }
    renderFrame(frame) {
      this.frame = frame;
      this.draw();
    }
    draw() {
      const gl = this.gl, sc = this.resource, fr = this.frame;
      if (!gl || !sc) return;
      const cv = this.canvas;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(cv.clientWidth * dpr)), h = Math.max(1, Math.floor(cv.clientHeight * dpr));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h);
      const sky = sc.environment.sky;
      const bg = hex(sky.bottom);
      gl.clearColor(bg[0], bg[1], bg[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      const proj = perspective(60 * Math.PI / 180, w / h, 0.1, 600);
      // 相机
      let eye, center;
      const hp = fr.heli.pos || [0, 1, 0];
      const he = fr.heli.euler || [0, 0, 0];
      const camDef = sc.cameras[fr.cam] || sc.cameras.chase;
      const zoom = fr.zoom || 1;
      if (camDef.mode === 'free') {
        eye = camDef.pos; center = camDef.target;
      } else {
        const back = camDef.dist * zoom, up = camDef.height * zoom;
        const yaw = he[1];
        eye = [hp[0] - Math.sin(yaw) * back, hp[1] + up, hp[2] - Math.cos(yaw) * back];
        center = [hp[0] + Math.sin(yaw) * (camDef.lookAhead || 0), hp[1] + 1, hp[2] + Math.cos(yaw) * (camDef.lookAhead || 0)];
      }
      const view = lookAt(eye, center, [0, 1, 0]);
      const u = this.prog;
      gl.useProgram(u);
      const L = (n) => gl.getUniformLocation(u, n);
      gl.uniformMatrix4fv(L('uProj'), false, proj);
      gl.uniformMatrix4fv(L('uView'), false, view);
      const sun = sc.environment.sky.sun;
      gl.uniform3fv(L('uSunDir'), sun);
      gl.uniform3fv(L('uSunColor'), hex(sky.sunColor).map(v => v * 1.1));
      gl.uniform3fv(L('uSky'), hex(sky.top));
      gl.uniform3fv(L('uGround'), [0.23, 0.29, 0.18]);
      gl.uniform3fv(L('uCamPos'), eye);
      gl.uniform3fv(L('uFogColor'), hex(sky.fog[0]));
      gl.uniform1f(L('uFogNear'), sky.fog[1]); gl.uniform1f(L('uFogFar'), sky.fog[2]);
      const drawMesh = (mesh, model, color, metal, rough, tex) => {
        gl.uniformMatrix4fv(L('uModel'), false, model);
        gl.uniform3fv(L('uColor'), color);
        gl.uniform1f(L('uMetal'), metal || 0); gl.uniform1f(L('uRough'), rough || 0.6);
        gl.uniform1f(L('uUseTex'), tex ? 1 : 0);
        if (tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(L('uTex'), 0); }
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
        const aPos = gl.getAttribLocation(u, 'aPos'), aNormal = gl.getAttribLocation(u, 'aNormal');
        gl.enableVertexAttribArray(aPos); gl.enableVertexAttribArray(aNormal);
        gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 24, 12);
        gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      };
      const I = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
      // 地形
      const g1 = hex(sc.environment.groundColor), g2 = hex(sc.environment.groundColor2);
      drawMesh(this.terrain, I, g1, 0, 0.95);
      // 停机坪
      for (const p of sc.environment.helipads) {
        const mesh = this.pads[sc.environment.helipads.indexOf(p)];
        drawMesh(mesh, trs([p.x, 0.1, p.z], [0, 0, 0]), [0.32, 0.33, 0.38], 0.1, 0.5);
      }
      // 建筑
      for (const b of sc.environment.buildings) {
        const mesh = this.buildings[sc.environment.buildings.indexOf(b)];
        drawMesh(mesh, trs([b.x, b.h / 2, b.z], [0, 0, 0]), [0.55, 0.5, 0.62], 0.2, 0.7);
      }
      // 树
      for (const t of this.trees) {
        drawMesh(t.trunk, trs([t.x, t.y + 1.2 * 1, t.z], [0, 0, 0]), [0.3, 0.2, 0.12], 0, 0.9);
        drawMesh(t.top, trs([t.x, t.y + 3.4, t.z], [0, 0, 0]), [0.16, 0.35, 0.14], 0, 0.9);
      }
      // 草
      drawMesh(this.grass, I, hex(sc.environment.grass.color), 0, 1);
      // 直升机
      const parts = sc.heli.parts;
      const rotorAngle = fr.heli.rotor || 0;
      const dmg = fr.heli.damage || {};
      const crashed = fr.heli.crashed;
      const drawPart = (id, parentModel) => {
        const p = parts[id];
        if (!p) return;
        let model = mul4(parentModel, trs(p.pos, p.rot));
        let skip = false;
        if (dmg[id] === 2) skip = true; // 脱落部件由碎片表现
        if (!skip) {
          if (p.geo.type === 'rotor' && p.spin === 'y') model = mul4(model, trs([0, 0, 0], [0, rotorAngle, 0]));
          if (p.geo.type === 'rotor' && p.spin === 'x') model = mul4(model, trs([0, 0, 0], [rotorAngle * 3, 0, 0]));
          const col = hex(p.geo.color);
          const d = dmg[id] || 0;
          const dc = d === 1 ? [col[0] * 0.5, col[1] * 0.5, col[2] * 0.5] : col;
          drawMesh(this.partMeshes[id], model, dc, p.geo.metal || 0, p.geo.rough || 0.5, this.labelTex[id]);
        }
        // 子部件
        for (const cid of Object.keys(parts)) {
          if (parts[cid].parent === id) drawPart(cid, model);
        }
      };
      drawPart(sc.heli.root, mul4(trs(hp, he), I));
      // 影子（实时 blob 投影）
      const th = (x, z) => {
        let y = 0;
        for (const hh of sc.environment.terrain.hills) y += hh[0] * Math.sin(x * hh[2] + hh[1]) * Math.cos(z * hh[3] + hh[1] * 0.7);
        for (const f of sc.environment.terrain.flat) if (x >= f[0] && x <= f[2] && z >= f[1] && z <= f[3]) return 0;
        return y;
      };
      const gh = th(hp[0], hp[2]);
      const alt = Math.max(0, hp[1] - gh);
      const sSize = Math.max(0.4, 3.2 - alt * 0.08);
      const alpha = Math.max(0.08, 0.4 - alt * 0.02);
      const sp = this.progP;
      gl.useProgram(sp);
      gl.uniformMatrix4fv(gl.getUniformLocation(sp, 'uProj'), false, proj);
      gl.uniformMatrix4fv(gl.getUniformLocation(sp, 'uView'), false, view);
      gl.uniform3fv(gl.getUniformLocation(sp, 'uCenter'), [hp[0], gh + 0.06, hp[2]]);
      gl.uniform1f(gl.getUniformLocation(sp, 'uSize'), sSize);
      gl.uniform4f(gl.getUniformLocation(sp, 'uColor'), 0, 0, 0, alpha);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      gl.enableVertexAttribArray(gl.getAttribLocation(sp, 'aPos'));
      gl.vertexAttribPointer(gl.getAttribLocation(sp, 'aPos'), 3, gl.FLOAT, false, 12, 0);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disable(gl.BLEND);
      // 粒子
      for (const pt of (fr.particles || [])) {
        gl.useProgram(sp);
        gl.uniformMatrix4fv(gl.getUniformLocation(sp, 'uProj'), false, proj);
        gl.uniformMatrix4fv(gl.getUniformLocation(sp, 'uView'), false, view);
        gl.uniform3fv(gl.getUniformLocation(sp, 'uCenter'), [pt.x, pt.y, pt.z]);
        gl.uniform1f(gl.getUniformLocation(sp, 'uSize'), pt.kind === 'fire' ? 0.7 : 0.45);
        const c = pt.kind === 'fire' ? [1, 0.5, 0.1, 0.8] : pt.kind === 'smoke' ? [0.25, 0.25, 0.3, 0.5] : pt.kind === 'debris' ? [0.4, 0.2, 0.6, 1] : [0.75, 0.68, 0.5, 0.6];
        gl.uniform4f(gl.getUniformLocation(sp, 'uColor'), c[0], c[1], c[2], c[3]);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
        gl.enableVertexAttribArray(gl.getAttribLocation(sp, 'aPos'));
        gl.vertexAttribPointer(gl.getAttribLocation(sp, 'aPos'), 3, gl.FLOAT, false, 12, 0);
        gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.disable(gl.BLEND);
      }
      // 事件闪光
      for (const ev of (fr.events || [])) {
        if (ev.type === 'impact' || ev.type === 'fire') {
          gl.useProgram(sp);
          gl.uniformMatrix4fv(gl.getUniformLocation(sp, 'uProj'), false, proj);
          gl.uniformMatrix4fv(gl.getUniformLocation(sp, 'uView'), false, view);
          gl.uniform3fv(gl.getUniformLocation(sp, 'uCenter'), [ev.x, th(ev.x, ev.z) + 1, ev.z]);
          gl.uniform1f(gl.getUniformLocation(sp, 'uSize'), 4);
          gl.uniform4f(gl.getUniformLocation(sp, 'uColor'), 1, 0.6, 0.1, 0.9);
          gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
          gl.enableVertexAttribArray(gl.getAttribLocation(sp, 'aPos'));
          gl.vertexAttribPointer(gl.getAttribLocation(sp, 'aPos'), 3, gl.FLOAT, false, 12, 0);
          gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
          gl.disable(gl.BLEND);
        }
      }
    }
  }

  window.GLScene = GLScene;
})();
