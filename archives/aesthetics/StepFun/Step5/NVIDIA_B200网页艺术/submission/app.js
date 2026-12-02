(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const bell = (x, center, width) => 1 - smoothstep(0, width, Math.abs(x - center));
  const fract = (v) => v - Math.floor(v);
  const TAU = Math.PI * 2;

  function mulberry32(seed) {
    return function random() {
      let t = seed += 0x6D2B79F5;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const CHAPTERS = ['封装', '版图', '计算', '数据流', '精度', '张量', '机房', '回流'];
  const HINTS = [
    '拖动 / WASD 旋转 · 点击展开',
    '移动光标 · 照亮版图',
    '滚动推进 · 观看任务汇聚',
    '滚动对比 · 供能与等待',
    '拖动帘幕 · 恢复局部细节',
    '移动光标 · 拨动经纬',
    '点击机柜 · 发送计算脉冲',
    ''
  ];

  const state = {
    progress: 0,
    exporting: false,
    exportTime: 0,
    exportFps: 60,
    explode: 0,
    explodeTarget: 0,
    precision: 0.58,
    precisionTarget: 0.58,
    orbitYaw: 0,
    orbitYawTarget: 0,
    orbitPitch: 0,
    orbitPitchTarget: 0,
    tensor: 0,
    tensorTarget: 0,
    tensorImpulse: 0,
    pulseStart: -100,
    pulseRack: 14,
    pointerX: 0.5,
    pointerY: 0.5,
    pointerActive: false,
    visualTime: 0,
    navAnimation: null,
    savedScroll: 0,
    ready: false
  };

  const glCanvas = $('#gl');
  const artCanvas = $('#art');
  const ctx = artCanvas.getContext('2d');
  const gl = glCanvas.getContext('webgl', {
    antialias: true,
    alpha: false,
    depth: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true
  });

  if (!gl) {
    $('#loading span').textContent = 'WEBGL IS REQUIRED';
    return;
  }

  const instancing = gl.getExtension('ANGLE_instanced_arrays');

  // ---------- Matrix math ----------
  function identity() {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  }

  function multiply(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] =
          a[r] * b[c * 4] +
          a[4 + r] * b[c * 4 + 1] +
          a[8 + r] * b[c * 4 + 2] +
          a[12 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }

  function compose(position, rotation, scale) {
    const [rx, ry, rz] = rotation;
    const [sx, sy, sz] = scale;
    const cx = Math.cos(rx), sxr = Math.sin(rx);
    const cy = Math.cos(ry), syr = Math.sin(ry);
    const cz = Math.cos(rz), szr = Math.sin(rz);
    const r00 = cz * cy;
    const r01 = cz * syr * sxr - szr * cx;
    const r02 = cz * syr * cx + szr * sxr;
    const r10 = szr * cy;
    const r11 = szr * syr * sxr + cz * cx;
    const r12 = szr * syr * cx - cz * sxr;
    const r20 = -syr;
    const r21 = cy * sxr;
    const r22 = cy * cx;
    return new Float32Array([
      r00 * sx, r10 * sx, r20 * sx, 0,
      r01 * sy, r11 * sy, r21 * sy, 0,
      r02 * sz, r12 * sz, r22 * sz, 0,
      position[0], position[1], position[2], 1
    ]);
  }

  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
  }

  function lookAt(eye, target, up) {
    let zx = eye[0] - target[0];
    let zy = eye[1] - target[1];
    let zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;
    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1
    ]);
  }

  function transformPoint(m, p) {
    const x = p[0], y = p[1], z = p[2];
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [
      (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
      (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
      (m[2] * x + m[6] * y + m[10] * z + m[14]) / w
    ];
  }

  function projectPoint(viewProj, p, offset = [0, 0]) {
    const x = p[0], y = p[1], z = p[2];
    const cw = viewProj[3] * x + viewProj[7] * y + viewProj[11] * z + viewProj[15];
    const nx = (viewProj[0] * x + viewProj[4] * y + viewProj[8] * z + viewProj[12]) / cw + offset[0];
    const ny = (viewProj[1] * x + viewProj[5] * y + viewProj[9] * z + viewProj[13]) / cw + offset[1];
    return { x: (nx * 0.5 + 0.5) * innerWidth, y: (-ny * 0.5 + 0.5) * innerHeight, w: cw };
  }

  // ---------- Shaders ----------
  function compileShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(message);
    }
    return shader;
  }

  function createProgram(vertexSource, fragmentSource) {
    const program = gl.createProgram();
    const vs = compileShader(gl.VERTEX_SHADER, vertexSource);
    const fs = compileShader(gl.FRAGMENT_SHADER, fragmentSource);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program));
    }
    return program;
  }

  const solidProgram = createProgram(`
    precision highp float;
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    attribute vec4 iM0;
    attribute vec4 iM1;
    attribute vec4 iM2;
    attribute vec4 iM3;
    attribute vec4 iColor;
    uniform mat4 uViewProj;
    uniform vec2 uOffset;
    varying vec3 vNormal;
    varying vec3 vWorld;
    varying vec3 vColor;
    varying float vEmission;
    void main() {
      mat4 model = mat4(iM0, iM1, iM2, iM3);
      vec4 world = model * vec4(aPosition, 1.0);
      vWorld = world.xyz;
      vNormal = normalize(mat3(model) * aNormal);
      vColor = iColor.rgb;
      vEmission = iColor.a;
      vec4 clip = uViewProj * world;
      clip.xy += uOffset * clip.w;
      gl_Position = clip;
    }
  `, `
    precision highp float;
    uniform vec3 uEye;
    uniform vec3 uPointerLight;
    uniform float uPointerActive;
    uniform float uOpacity;
    varying vec3 vNormal;
    varying vec3 vWorld;
    varying vec3 vColor;
    varying float vEmission;
    void main() {
      vec3 n = normalize(vNormal);
      vec3 v = normalize(uEye - vWorld);
      vec3 l1 = normalize(vec3(-0.45, 0.82, 0.55));
      vec3 l2 = normalize(vec3(0.65, 0.28, -0.7));
      float d1 = max(dot(n, l1), 0.0);
      float d2 = max(dot(n, l2), 0.0);
      vec3 h = normalize(l1 + v);
      float spec = pow(max(dot(n, h), 0.0), 46.0);
      float fresnel = pow(1.0 - max(dot(n, v), 0.0), 3.0);
      vec3 color = vColor * (0.15 + d1 * 0.72 + d2 * 0.2);
      color += vec3(0.72, 0.9, 0.6) * spec * 0.42;
      color += vColor * fresnel * 0.32;
      float pointerDiffuse = max(dot(n, normalize(uPointerLight - vWorld)), 0.0);
      color += vColor * pointerDiffuse * uPointerActive * 0.95;
      color = mix(color, vColor * 1.7, vEmission);
      float fog = smoothstep(52.0, 175.0, distance(uEye, vWorld));
      color = mix(color, vec3(0.018, 0.027, 0.021), fog * 0.86);
      color = mix(vec3(0.018, 0.027, 0.021), color, uOpacity);
      gl_FragColor = vec4(color, 1.0);
    }
  `);

  const lineProgram = createProgram(`
    precision highp float;
    attribute vec3 aPosition;
    attribute vec4 aColor;
    uniform mat4 uViewProj;
    uniform vec2 uOffset;
    varying vec4 vColor;
    void main() {
      vColor = aColor;
      vec4 clip = uViewProj * vec4(aPosition, 1.0);
      clip.xy += uOffset * clip.w;
      gl_Position = clip;
    }
  `, `
    precision highp float;
    uniform float uOpacity;
    varying vec4 vColor;
    void main() {
      gl_FragColor = vec4(vColor.rgb, vColor.a * uOpacity);
    }
  `);

  const particleProgram = createProgram(`
    precision highp float;
    attribute vec3 aPosition;
    attribute vec3 aColor;
    attribute float aSeed;
    attribute float aSize;
    uniform mat4 uViewProj;
    uniform mat4 uModel;
    uniform vec2 uOffset;
    uniform float uTime;
    uniform float uMode;
    uniform float uSupplyL;
    uniform float uSupplyR;
    uniform float uPointScale;
    varying vec3 vColor;
    varying float vAlpha;
    void main() {
      vec3 p = aPosition;
      float activation = 1.0;
      if (uMode > 0.5 && uMode < 1.5) {
        float wave = sin(aSeed * 43.0 + uTime * 2.2 + p.x * 0.72 + p.z * 0.31) * 0.5 + 0.5;
        float supply = p.x < 0.0 ? uSupplyL : uSupplyR;
        activation = smoothstep(0.12, 0.82, wave * 0.68 + supply * 0.52);
        p.y += activation * 0.11;
        vColor = mix(vec3(0.08, 0.12, 0.085), aColor, activation * (0.28 + supply * 0.72));
        vAlpha = (0.18 + activation * 0.82) * (0.32 + supply * 0.68);
      } else if (uMode > 1.5 && uMode < 2.5) {
        vColor = aColor;
        vAlpha = 0.92;
      } else if (uMode > 2.5) {
        float shimmer = sin(aSeed * 37.0 + uTime * 2.8) * 0.5 + 0.5;
        vColor = aColor * (0.72 + shimmer * 0.5);
        vAlpha = 0.58 + shimmer * 0.42;
      } else {
        vColor = aColor;
        vAlpha = 0.22 + 0.18 * sin(aSeed * 31.0 + uTime * 0.45);
      }
      vec4 world = uModel * vec4(p, 1.0);
      vec4 clip = uViewProj * world;
      clip.xy += uOffset * clip.w;
      gl_Position = clip;
      gl_PointSize = clamp(aSize * uPointScale / max(1.0, clip.w), 1.0, 44.0);
    }
  `, `
    precision highp float;
    uniform float uOpacity;
    varying vec3 vColor;
    varying float vAlpha;
    void main() {
      vec2 q = gl_PointCoord - 0.5;
      float d = length(q);
      if (d > 0.5) discard;
      float core = smoothstep(0.5, 0.04, d);
      float halo = smoothstep(0.5, 0.16, d) * 0.34;
      float alpha = (core + halo) * vAlpha * uOpacity;
      gl_FragColor = vec4(vColor * (0.8 + core * 0.8), alpha);
    }
  `);

  const mapProgram = createProgram(`
    precision highp float;
    attribute vec3 aPosition;
    attribute vec2 aUV;
    uniform mat4 uModel;
    uniform mat4 uViewProj;
    uniform vec2 uOffset;
    varying vec2 vUV;
    void main() {
      vUV = aUV;
      vec4 clip = uViewProj * uModel * vec4(aPosition, 1.0);
      clip.xy += uOffset * clip.w;
      gl_Position = clip;
    }
  `, `
    precision highp float;
    uniform sampler2D uMap;
    uniform float uTime;
    uniform float uQuant;
    uniform float uReveal;
    uniform float uCurtain;
    uniform float uOpacity;
    varying vec2 vUV;
    vec3 quantizeColor(vec3 c, float levels) {
      return floor(c * levels + 0.5) / levels;
    }
    void main() {
      vec4 mapSample = texture2D(uMap, vUV);
      vec3 src = mapSample.rgb;
      float bayer = mod(floor(vUV.x * 320.0) + 2.0 * floor(vUV.y * 320.0), 4.0) / 3.0;
      vec3 coarse = quantizeColor(src + (bayer - 0.5) / uQuant, uQuant);
      vec2 cells = vec2(26.0, 20.0);
      vec2 block = (floor(vUV * cells) + 0.5) / cells;
      vec2 texelOffset = 1.0 / vec2(1024.0);
      vec3 average = texture2D(uMap, block).rgb * 0.4;
      average += texture2D(uMap, block + vec2(texelOffset.x * 5.0, 0.0)).rgb * 0.15;
      average += texture2D(uMap, block - vec2(texelOffset.x * 5.0, 0.0)).rgb * 0.15;
      average += texture2D(uMap, block + vec2(0.0, texelOffset.y * 5.0)).rgb * 0.15;
      average += texture2D(uMap, block - vec2(0.0, texelOffset.y * 5.0)).rgb * 0.15;
      vec3 local = clamp((src - average) * 2.35 + average, 0.0, 1.0);
      local = quantizeColor(local, max(5.0, uQuant * 0.65));
      float curtain = smoothstep(uCurtain - 0.012, uCurtain + 0.012, vUV.x);
      vec3 color = mix(coarse, local, curtain * uReveal);
      vec2 gridDistance = abs(fract(vUV * cells) - 0.5);
      float grid = smoothstep(0.465, 0.5, max(gridDistance.x, gridDistance.y));
      color += vec3(0.11, 0.18, 0.07) * grid * curtain * uReveal;
      float scan = pow(max(0.0, sin((vUV.y * 34.0 - uTime * 0.62) * 6.28318)), 22.0);
      color += vec3(0.05, 0.09, 0.03) * scan;
      color = pow(max(color, vec3(0.0)), vec3(0.88));
      gl_FragColor = vec4(color, mapSample.a * uOpacity);
    }
  `);

  const solidLoc = {
    position: gl.getAttribLocation(solidProgram, 'aPosition'),
    normal: gl.getAttribLocation(solidProgram, 'aNormal'),
    m0: gl.getAttribLocation(solidProgram, 'iM0'),
    m1: gl.getAttribLocation(solidProgram, 'iM1'),
    m2: gl.getAttribLocation(solidProgram, 'iM2'),
    m3: gl.getAttribLocation(solidProgram, 'iM3'),
    color: gl.getAttribLocation(solidProgram, 'iColor'),
    viewProj: gl.getUniformLocation(solidProgram, 'uViewProj'),
    offset: gl.getUniformLocation(solidProgram, 'uOffset'),
    eye: gl.getUniformLocation(solidProgram, 'uEye'),
    pointerLight: gl.getUniformLocation(solidProgram, 'uPointerLight'),
    pointerActive: gl.getUniformLocation(solidProgram, 'uPointerActive'),
    opacity: gl.getUniformLocation(solidProgram, 'uOpacity')
  };

  const lineLoc = {
    position: gl.getAttribLocation(lineProgram, 'aPosition'),
    color: gl.getAttribLocation(lineProgram, 'aColor'),
    viewProj: gl.getUniformLocation(lineProgram, 'uViewProj'),
    offset: gl.getUniformLocation(lineProgram, 'uOffset'),
    opacity: gl.getUniformLocation(lineProgram, 'uOpacity')
  };

  const particleLoc = {
    position: gl.getAttribLocation(particleProgram, 'aPosition'),
    color: gl.getAttribLocation(particleProgram, 'aColor'),
    seed: gl.getAttribLocation(particleProgram, 'aSeed'),
    size: gl.getAttribLocation(particleProgram, 'aSize'),
    viewProj: gl.getUniformLocation(particleProgram, 'uViewProj'),
    model: gl.getUniformLocation(particleProgram, 'uModel'),
    offset: gl.getUniformLocation(particleProgram, 'uOffset'),
    time: gl.getUniformLocation(particleProgram, 'uTime'),
    mode: gl.getUniformLocation(particleProgram, 'uMode'),
    supplyL: gl.getUniformLocation(particleProgram, 'uSupplyL'),
    supplyR: gl.getUniformLocation(particleProgram, 'uSupplyR'),
    pointScale: gl.getUniformLocation(particleProgram, 'uPointScale'),
    opacity: gl.getUniformLocation(particleProgram, 'uOpacity')
  };

  const mapLoc = {
    position: gl.getAttribLocation(mapProgram, 'aPosition'),
    uv: gl.getAttribLocation(mapProgram, 'aUV'),
    model: gl.getUniformLocation(mapProgram, 'uModel'),
    viewProj: gl.getUniformLocation(mapProgram, 'uViewProj'),
    offset: gl.getUniformLocation(mapProgram, 'uOffset'),
    map: gl.getUniformLocation(mapProgram, 'uMap'),
    time: gl.getUniformLocation(mapProgram, 'uTime'),
    quant: gl.getUniformLocation(mapProgram, 'uQuant'),
    reveal: gl.getUniformLocation(mapProgram, 'uReveal'),
    curtain: gl.getUniformLocation(mapProgram, 'uCurtain'),
    opacity: gl.getUniformLocation(mapProgram, 'uOpacity')
  };

  // ---------- Geometry ----------
  function createBoxGeometry() {
    const p = [], n = [];
    const faces = [
      [[1, 0, 0], [[0.5,-0.5,-0.5],[0.5,0.5,-0.5],[0.5,0.5,0.5],[0.5,-0.5,-0.5],[0.5,0.5,0.5],[0.5,-0.5,0.5]]],
      [[-1, 0, 0], [[-0.5,-0.5,0.5],[-0.5,0.5,0.5],[-0.5,0.5,-0.5],[-0.5,-0.5,0.5],[-0.5,0.5,-0.5],[-0.5,-0.5,-0.5]]],
      [[0, 1, 0], [[-0.5,0.5,-0.5],[-0.5,0.5,0.5],[0.5,0.5,0.5],[-0.5,0.5,-0.5],[0.5,0.5,0.5],[0.5,0.5,-0.5]]],
      [[0, -1, 0], [[-0.5,-0.5,0.5],[-0.5,-0.5,-0.5],[0.5,-0.5,-0.5],[-0.5,-0.5,0.5],[0.5,-0.5,-0.5],[0.5,-0.5,0.5]]],
      [[0, 0, 1], [[-0.5,-0.5,0.5],[0.5,-0.5,0.5],[0.5,0.5,0.5],[-0.5,-0.5,0.5],[0.5,0.5,0.5],[-0.5,0.5,0.5]]],
      [[0, 0, -1], [[0.5,-0.5,-0.5],[-0.5,-0.5,-0.5],[-0.5,0.5,-0.5],[0.5,-0.5,-0.5],[-0.5,0.5,-0.5],[0.5,0.5,-0.5]]]
    ];
    for (const [normal, vertices] of faces) {
      for (const vertex of vertices) {
        p.push(...vertex);
        n.push(...normal);
      }
    }
    const data = new Float32Array(p.length * 2);
    for (let i = 0; i < p.length / 3; i++) {
      data.set([p[i * 3], p[i * 3 + 1], p[i * 3 + 2], n[i * 3], n[i * 3 + 1], n[i * 3 + 2]], i * 6);
    }
    return data;
  }

  const boxVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, boxVBO);
  gl.bufferData(gl.ARRAY_BUFFER, createBoxGeometry(), gl.STATIC_DRAW);

  const instanceVBO = gl.createBuffer();
  const lineVBO = gl.createBuffer();
  const particleVBO = gl.createBuffer();

  const quadVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -0.5, 0, 0.5, 0, 0,
     0.5, 0, 0.5, 1, 0,
     0.5, 0,-0.5, 1, 1,
    -0.5, 0, 0.5, 0, 0,
     0.5, 0,-0.5, 1, 1,
    -0.5, 0,-0.5, 0, 1
  ]), gl.STATIC_DRAW);

  class InstanceBatch {
    constructor(capacity) {
      this.capacity = capacity;
      this.data = new Float32Array(capacity * 20);
      this.count = 0;
    }
    reset() { this.count = 0; }
    add(matrix, color, emission = 0) {
      if (this.count >= this.capacity) return;
      const offset = this.count * 20;
      this.data.set(matrix, offset);
      this.data[offset + 16] = color[0];
      this.data[offset + 17] = color[1];
      this.data[offset + 18] = color[2];
      this.data[offset + 19] = emission;
      this.count++;
    }
  }

  class LineBatch {
    constructor(capacity) {
      this.capacity = capacity;
      this.data = new Float32Array(capacity * 7);
      this.count = 0;
    }
    reset() { this.count = 0; }
    add(a, b, color, alpha = 1) {
      if (this.count + 2 > this.capacity) return;
      let i = this.count * 7;
      this.data[i++] = a[0]; this.data[i++] = a[1]; this.data[i++] = a[2];
      this.data[i++] = color[0]; this.data[i++] = color[1]; this.data[i++] = color[2]; this.data[i++] = alpha;
      this.data[i++] = b[0]; this.data[i++] = b[1]; this.data[i++] = b[2];
      this.data[i++] = color[0]; this.data[i++] = color[1]; this.data[i++] = color[2]; this.data[i++] = alpha;
      this.count += 2;
    }
  }

  class ParticleBatch {
    constructor(capacity) {
      this.capacity = capacity;
      this.data = new Float32Array(capacity * 8);
      this.count = 0;
    }
    reset() { this.count = 0; }
    add(position, color, seed, size) {
      if (this.count >= this.capacity) return;
      const i = this.count * 8;
      this.data[i] = position[0];
      this.data[i + 1] = position[1];
      this.data[i + 2] = position[2];
      this.data[i + 3] = color[0];
      this.data[i + 4] = color[1];
      this.data[i + 5] = color[2];
      this.data[i + 6] = seed;
      this.data[i + 7] = size;
      this.count++;
    }
  }

  const packageBatch = new InstanceBatch(420);
  const trayBatch = new InstanceBatch(520);
  const rackBatch = new InstanceBatch(520);
  const hallBatch = new InstanceBatch(900);
  const lineBatch = new LineBatch(24000);
  const computeBatch = new ParticleBatch(5200);
  const flowBatch = new ParticleBatch(620);
  const utilityBatch = new ParticleBatch(620);
  const dustBatch = new ParticleBatch(320);
  const tensorBatch = new ParticleBatch(900);

  function addBox(batch, parent, position, scale, color, emission = 0, rotation = [0, 0, 0]) {
    const local = compose(position, rotation, scale);
    batch.add(multiply(parent, local), color, emission);
  }

  function addLocalLine(a, b, color, alpha, parent) {
    lineBatch.add(transformPoint(parent, a), transformPoint(parent, b), color, alpha);
  }

  // ---------- Procedural die map ----------
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = 1024;
  mapCanvas.height = 1024;
  const mapCtx = mapCanvas.getContext('2d', { willReadFrequently: true });
  const random = mulberry32(200208);

  function generateMap() {
    const c = mapCtx;
    c.clearRect(0, 0, 1024, 1024);
    c.lineJoin = 'round';
    c.lineCap = 'round';

    const substrate = c.createLinearGradient(80, 80, 944, 944);
    substrate.addColorStop(0, 'rgba(44,67,45,.34)');
    substrate.addColorStop(0.5, 'rgba(15,29,19,.62)');
    substrate.addColorStop(1, 'rgba(37,58,38,.3)');
    c.fillStyle = substrate;
    c.fillRect(54, 54, 916, 916);
    c.strokeStyle = 'rgba(183,245,107,.44)';
    c.lineWidth = 2;
    c.strokeRect(54, 54, 916, 916);
    c.strokeStyle = 'rgba(183,245,107,.12)';
    c.strokeRect(70, 70, 884, 884);

    // Interposer routing field.
    for (let i = 0; i < 150; i++) {
      const side = i % 4;
      let x, y, ex, ey;
      if (side === 0) { x = 90 + random() * 844; y = 82; ex = 160 + random() * 704; ey = 180 + random() * 660; }
      else if (side === 1) { x = 942; y = 90 + random() * 844; ex = 160 + random() * 704; ey = 180 + random() * 660; }
      else if (side === 2) { x = 90 + random() * 844; y = 942; ex = 160 + random() * 704; ey = 180 + random() * 660; }
      else { x = 82; y = 90 + random() * 844; ex = 160 + random() * 704; ey = 180 + random() * 660; }
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(ex, y);
      c.lineTo(ex, ey);
      c.strokeStyle = i % 5 === 0 ? 'rgba(142,217,207,.22)' : 'rgba(183,245,107,.14)';
      c.lineWidth = i % 7 === 0 ? 2 : 1;
      c.stroke();
    }

    const dies = [
      { x: 132, y: 190, w: 366, h: 644 },
      { x: 526, y: 190, w: 366, h: 644 }
    ];

    for (let d = 0; d < dies.length; d++) {
      const die = dies[d];
      const grad = c.createLinearGradient(die.x, die.y, die.x + die.w, die.y + die.h);
      grad.addColorStop(0, 'rgba(24,43,27,.92)');
      grad.addColorStop(0.55, 'rgba(10,21,14,.96)');
      grad.addColorStop(1, 'rgba(31,52,31,.9)');
      c.fillStyle = grad;
      c.fillRect(die.x, die.y, die.w, die.h);
      c.strokeStyle = 'rgba(215,255,154,.66)';
      c.lineWidth = 2;
      c.strokeRect(die.x, die.y, die.w, die.h);
      c.strokeStyle = 'rgba(183,245,107,.14)';
      c.strokeRect(die.x + 9, die.y + 9, die.w - 18, die.h - 18);

      // City-like compute blocks.
      const cols = 13, rows = 22;
      const cw = (die.w - 28) / cols;
      const ch = (die.h - 28) / rows;
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          if (random() < 0.2) continue;
          const x = die.x + 14 + col * cw + random() * 3;
          const y = die.y + 14 + row * ch + random() * 3;
          const w = cw * (0.42 + random() * 0.42);
          const h = ch * (0.32 + random() * 0.48);
          const tone = random();
          c.fillStyle = tone > 0.82 ? 'rgba(230,241,216,.42)' : tone > 0.46 ? 'rgba(183,245,107,.25)' : 'rgba(79,127,70,.22)';
          c.fillRect(x, y, w, h);
          if (tone > 0.7) {
            c.strokeStyle = 'rgba(215,255,154,.56)';
            c.lineWidth = 1;
            c.strokeRect(x, y, w, h);
          }
        }
      }

      // Fine circuit traces.
      for (let i = 0; i < 135; i++) {
        const x = die.x + 16 + random() * (die.w - 32);
        const y = die.y + 16 + random() * (die.h - 32);
        const horizontal = random() > 0.5;
        const length = 18 + random() * 80;
        c.beginPath();
        c.moveTo(x, y);
        if (horizontal) {
          c.lineTo(x + length, y);
          c.lineTo(x + length, y + (random() - 0.5) * 54);
        } else {
          c.lineTo(x, y + length);
          c.lineTo(x + (random() - 0.5) * 54, y + length);
        }
        c.strokeStyle = i % 9 === 0 ? 'rgba(142,217,207,.62)' : i % 4 === 0 ? 'rgba(233,244,222,.38)' : 'rgba(183,245,107,.36)';
        c.lineWidth = i % 9 === 0 ? 1.8 : 1;
        c.stroke();
      }

      // Cache bands.
      for (let i = 0; i < 4; i++) {
        const y = die.y + die.h * (0.18 + i * 0.21);
        c.fillStyle = 'rgba(142,217,207,.1)';
        c.fillRect(die.x + 18, y, die.w - 36, 8);
        c.strokeStyle = 'rgba(142,217,207,.32)';
        c.beginPath();
        c.moveTo(die.x + 18, y + 4);
        c.lineTo(die.x + die.w - 18, y + 4);
        c.stroke();
      }
    }

    // The seam that behaves as one GPU.
    c.fillStyle = 'rgba(3,8,5,.9)';
    c.fillRect(504, 184, 16, 656);
    c.strokeStyle = 'rgba(215,255,154,.9)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(512, 190);
    c.lineTo(512, 834);
    c.stroke();
    for (let i = 0; i < 28; i++) {
      const y = 210 + i * 22;
      c.strokeStyle = i % 3 === 0 ? 'rgba(142,217,207,.88)' : 'rgba(183,245,107,.62)';
      c.lineWidth = i % 3 === 0 ? 3 : 1.5;
      c.beginPath();
      c.moveTo(486, y);
      c.lineTo(538, y + (i % 2 ? 5 : -5));
      c.stroke();
    }

    // Eight HBM3e stacks.
    const hbm = [
      [284, 112, 116, 54], [454, 112, 116, 54], [624, 112, 116, 54],
      [284, 858, 116, 54], [454, 858, 116, 54], [624, 858, 116, 54],
      [82, 474, 54, 116], [888, 474, 54, 116]
    ];
    for (let i = 0; i < hbm.length; i++) {
      const [x, y, w, h] = hbm[i];
      c.fillStyle = 'rgba(18,31,22,.94)';
      c.fillRect(x, y, w, h);
      c.strokeStyle = 'rgba(183,245,107,.62)';
      c.lineWidth = 1.5;
      c.strokeRect(x, y, w, h);
      for (let j = 1; j < 8; j++) {
        c.strokeStyle = j % 2 ? 'rgba(142,217,207,.26)' : 'rgba(183,245,107,.2)';
        c.beginPath();
        if (w > h) { c.moveTo(x + 5, y + j * h / 8); c.lineTo(x + w - 5, y + j * h / 8); }
        else { c.moveTo(x + j * w / 8, y + 5); c.lineTo(x + j * w / 8, y + h - 5); }
        c.stroke();
      }
      c.fillStyle = 'rgba(230,241,216,.5)';
      for (let j = 0; j < 6; j++) {
        if (w > h) c.fillRect(x + 10 + j * 17, y + h - 9, 8, 3);
        else c.fillRect(x + w - 9, y + 10 + j * 17, 3, 8);
      }
    }

    // Small substrate components.
    for (let i = 0; i < 70; i++) {
      const x = 84 + random() * 856;
      const y = 84 + random() * 856;
      if (x > 120 && x < 904 && y > 180 && y < 844) continue;
      c.fillStyle = i % 6 === 0 ? 'rgba(230,170,104,.42)' : 'rgba(183,245,107,.2)';
      c.fillRect(x, y, 4 + random() * 9, 3 + random() * 6);
    }
  }

  generateMap();

  const mapTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, mapTexture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mapCanvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const computePoints = [];
  const mapPixels = mapCtx.getImageData(0, 0, 1024, 1024).data;
  for (let y = 0; y < 1024; y += 3) {
    for (let x = 0; x < 1024; x += 3) {
      const i = (y * 1024 + x) * 4;
      const r = mapPixels[i], g = mapPixels[i + 1], b = mapPixels[i + 2], a = mapPixels[i + 3];
      const wx = (x / 1024 - 0.5) * 12;
      const wz = (y / 1024 - 0.5) * 10;
      if (a > 55 && g > 48 && Math.abs(wx) < 4.75 && Math.abs(wz) < 3.55 && random() < 0.34) {
        computePoints.push({
          p: [wx + (random() - 0.5) * 0.05, 1.02 + random() * 0.05, wz + (random() - 0.5) * 0.05],
          c: [0.36 + g / 255 * 0.34, 0.55 + g / 255 * 0.42, 0.2 + b / 255 * 0.24],
          seed: random(),
          size: 0.045 + random() * 0.065
        });
      }
    }
  }

  if (computePoints.length > 5000) {
    for (let i = computePoints.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      const tmp = computePoints[i];
      computePoints[i] = computePoints[j];
      computePoints[j] = tmp;
    }
    computePoints.length = 5000;
  }

  const taskSeeds = Array.from({ length: 150 }, () => ({
    angle: random() * TAU,
    delay: random(),
    target: Math.floor(random() * computePoints.length),
    size: 2 + random() * 5,
    spin: random() * TAU
  }));

  const dust = Array.from({ length: 260 }, () => ({
    p: [(random() - 0.5) * 70, random() * 28 - 2, (random() - 0.5) * 70],
    c: [0.22 + random() * 0.2, 0.36 + random() * 0.24, 0.18 + random() * 0.12],
    seed: random(),
    size: 0.025 + random() * 0.045
  }));

  // ---------- Scene data ----------
  const hbmLocal = [
    [-3.7, -4.25], [0, -4.25], [3.7, -4.25],
    [-3.7, 4.25], [0, 4.25], [3.7, 4.25],
    [-5.25, 0], [5.25, 0]
  ];

  const flowPaths = hbmLocal.map(([x, z], index) => {
    const dieX = x < -0.1 ? -2.3 : x > 0.1 ? 2.3 : (index % 2 ? 2.3 : -2.3);
    const dieZ = (index % 3 - 1) * 1.55;
    const cacheZ = [-2.3, 0, 2.3][index % 3];
    return [
      [x, 0.64, z],
      [x, 0.42, z * 0.72],
      [dieX + (x < 0 ? -1.9 : 1.9), 0.42, z * 0.48],
      [dieX + (x < 0 ? -1.25 : 1.25), 0.54, cacheZ],
      [dieX + (x < 0 ? -0.55 : 0.55), 0.62, cacheZ],
      [dieX, 0.74, dieZ * 0.42]
    ];
  });

  const seamFlowPath = [
    [-2.3, 0.76, -0.35],
    [-1.15, 0.82, -0.12],
    [0, 0.88, 0],
    [1.15, 0.82, 0.12],
    [2.3, 0.76, 0.35]
  ];

  const rackPositions = [];
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 6; col++) {
      rackPositions.push([(col - 2.5) * 18, 0, (row - 2) * 16 - 4]);
    }
  }

  const networkEdges = [];
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 6; col++) {
      const i = row * 6 + col;
      if (col < 5) networkEdges.push([i, i + 1]);
      if (row < 4) networkEdges.push([i, i + 6]);
    }
  }

  const cameraKeys = [
    { p: 0.00, eye: [13.8, 12.2, 15.8], target: [0, 0.1, 0], fov: 35, offset: [0.22, 0.01] },
    { p: 0.62, eye: [9.2, 10.4, 11.8], target: [-0.4, 0.2, 0], fov: 35, offset: [0.24, 0.01] },
    { p: 1.00, eye: [0.01, 18.5, 0.02], target: [0, 0, 0], fov: 39, offset: [0.17, 0] },
    { p: 1.62, eye: [-1.7, 12.2, 0.03], target: [-1.9, 0, 0], fov: 37, offset: [0.2, 0] },
    { p: 2.00, eye: [-2.0, 8.1, 0.04], target: [-2.0, 0.3, 0], fov: 35, offset: [0.2, 0.02] },
    { p: 2.62, eye: [-2.0, 5.9, 0.05], target: [-2.0, 0.45, 0], fov: 34, offset: [0.22, 0.03] },
    { p: 3.00, eye: [12.6, 10.8, 14.2], target: [0, 0.1, 0], fov: 35, offset: [0.2, 0] },
    { p: 3.62, eye: [10.4, 9.6, 12.2], target: [0, 0.2, 0], fov: 35, offset: [0.2, 0] },
    { p: 4.00, eye: [0.01, 18.5, 0.02], target: [0, 0, 0], fov: 39, offset: [0.17, 0] },
    { p: 4.62, eye: [0.01, 13.2, 0.02], target: [0, 0, 0], fov: 38, offset: [0.17, 0] },
    { p: 5.00, eye: [0.01, 14.8, 7.8], target: [0, 0.3, 0], fov: 38, offset: [0.12, 0] },
    { p: 5.62, eye: [0.01, 10.8, 6.1], target: [0, 0.45, 0], fov: 37, offset: [0.12, 0.02] },
    { p: 6.00, eye: [20.5, 17.2, 22.5], target: [-1.5, -0.1, -1.2], fov: 37, offset: [0.1, 0] },
    { p: 6.30, eye: [29.5, 22.5, 32.5], target: [0, 1.2, -1], fov: 38, offset: [0.06, 0] },
    { p: 6.52, eye: [36.5, 27.5, 40.5], target: [0, 11.5, 0], fov: 39, offset: [0.02, 0] },
    { p: 6.76, eye: [58, 39, 68], target: [0, 10, -8], fov: 42, offset: [0, 0] },
    { p: 6.90, eye: [43, 31, 49], target: [0, 8, -2], fov: 40, offset: [0.04, 0] },
    { p: 7.00, eye: [13.8, 12.2, 15.8], target: [0, 0.1, 0], fov: 35, offset: [0.22, 0.01] }
  ];

  function sampleCamera(p) {
    let a = cameraKeys[0], b = cameraKeys[cameraKeys.length - 1];
    for (let i = 0; i < cameraKeys.length - 1; i++) {
      if (p >= cameraKeys[i].p && p <= cameraKeys[i + 1].p) {
        a = cameraKeys[i]; b = cameraKeys[i + 1]; break;
      }
    }
    const t = smoothstep(a.p, b.p, p);
    return {
      eye: [lerp(a.eye[0], b.eye[0], t), lerp(a.eye[1], b.eye[1], t), lerp(a.eye[2], b.eye[2], t)],
      target: [lerp(a.target[0], b.target[0], t), lerp(a.target[1], b.target[1], t), lerp(a.target[2], b.target[2], t)],
      fov: lerp(a.fov, b.fov, t),
      offset: [lerp(a.offset[0], b.offset[0], t), lerp(a.offset[1], b.offset[1], t)]
    };
  }

  // ---------- Drawing ----------
  function setupSolidAttributes() {
    gl.bindBuffer(gl.ARRAY_BUFFER, boxVBO);
    gl.enableVertexAttribArray(solidLoc.position);
    gl.vertexAttribPointer(solidLoc.position, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(solidLoc.normal);
    gl.vertexAttribPointer(solidLoc.normal, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceVBO);
    const stride = 80;
    const attributes = [solidLoc.m0, solidLoc.m1, solidLoc.m2, solidLoc.m3, solidLoc.color];
    for (let i = 0; i < attributes.length; i++) {
      gl.enableVertexAttribArray(attributes[i]);
      gl.vertexAttribPointer(attributes[i], 4, gl.FLOAT, false, stride, i * 16);
      instancing.vertexAttribDivisorANGLE(attributes[i], 1);
    }
  }

  function drawInstances(batch, opacity, viewProj, camera, pointerLight) {
    if (!batch.count || opacity < 0.015) return;
    gl.useProgram(solidProgram);
    gl.uniformMatrix4fv(solidLoc.viewProj, false, viewProj);
    gl.uniform2fv(solidLoc.offset, camera.offset);
    gl.uniform3fv(solidLoc.eye, camera.eye);
    gl.uniform3fv(solidLoc.pointerLight, pointerLight);
    gl.uniform1f(solidLoc.pointerActive, state.pointerActive ? 1 : 0);
    gl.uniform1f(solidLoc.opacity, opacity);
    setupSolidAttributes();
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceVBO);
    gl.bufferData(gl.ARRAY_BUFFER, batch.data.subarray(0, batch.count * 20), gl.DYNAMIC_DRAW);
    instancing.drawArraysInstancedANGLE(gl.TRIANGLES, 0, 36, batch.count);
    for (const location of [solidLoc.m0, solidLoc.m1, solidLoc.m2, solidLoc.m3, solidLoc.color]) {
      instancing.vertexAttribDivisorANGLE(location, 0);
    }
  }

  function drawLines(opacity, viewProj, camera) {
    if (!lineBatch.count || opacity < 0.01) return;
    gl.useProgram(lineProgram);
    gl.uniformMatrix4fv(lineLoc.viewProj, false, viewProj);
    gl.uniform2fv(lineLoc.offset, camera.offset);
    gl.uniform1f(lineLoc.opacity, opacity);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVBO);
    gl.bufferData(gl.ARRAY_BUFFER, lineBatch.data.subarray(0, lineBatch.count * 7), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(lineLoc.position);
    gl.vertexAttribPointer(lineLoc.position, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(lineLoc.color);
    gl.vertexAttribPointer(lineLoc.color, 4, gl.FLOAT, false, 28, 12);
    gl.drawArrays(gl.LINES, 0, lineBatch.count);
  }

  function drawParticles(batch, mode, model, opacity, viewProj, camera, time, supplyL = 1, supplyR = 1) {
    if (!batch.count || opacity < 0.01) return;
    gl.useProgram(particleProgram);
    gl.uniformMatrix4fv(particleLoc.viewProj, false, viewProj);
    gl.uniformMatrix4fv(particleLoc.model, false, model);
    gl.uniform2fv(particleLoc.offset, camera.offset);
    gl.uniform1f(particleLoc.time, time);
    gl.uniform1f(particleLoc.mode, mode);
    gl.uniform1f(particleLoc.supplyL, supplyL);
    gl.uniform1f(particleLoc.supplyR, supplyR);
    gl.uniform1f(particleLoc.pointScale, glCanvas.height / (2 * Math.tan(camera.fov * Math.PI / 360)));
    gl.uniform1f(particleLoc.opacity, opacity);
    gl.bindBuffer(gl.ARRAY_BUFFER, particleVBO);
    gl.bufferData(gl.ARRAY_BUFFER, batch.data.subarray(0, batch.count * 8), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(particleLoc.position);
    gl.vertexAttribPointer(particleLoc.position, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(particleLoc.color);
    gl.vertexAttribPointer(particleLoc.color, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(particleLoc.seed);
    gl.vertexAttribPointer(particleLoc.seed, 1, gl.FLOAT, false, 32, 24);
    gl.enableVertexAttribArray(particleLoc.size);
    gl.vertexAttribPointer(particleLoc.size, 1, gl.FLOAT, false, 32, 28);
    gl.drawArrays(gl.POINTS, 0, batch.count);
  }

  function drawMap(model, viewProj, camera, time, quant, reveal, curtain, opacity) {
    if (opacity < 0.01) return;
    gl.useProgram(mapProgram);
    gl.uniformMatrix4fv(mapLoc.model, false, model);
    gl.uniformMatrix4fv(mapLoc.viewProj, false, viewProj);
    gl.uniform2fv(mapLoc.offset, camera.offset);
    gl.uniform1f(mapLoc.time, time);
    gl.uniform1f(mapLoc.quant, quant);
    gl.uniform1f(mapLoc.reveal, reveal);
    gl.uniform1f(mapLoc.curtain, curtain);
    gl.uniform1f(mapLoc.opacity, opacity);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, mapTexture);
    gl.uniform1i(mapLoc.map, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
    gl.enableVertexAttribArray(mapLoc.position);
    gl.vertexAttribPointer(mapLoc.position, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(mapLoc.uv);
    gl.vertexAttribPointer(mapLoc.uv, 2, gl.FLOAT, false, 20, 12);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function buildPackage(matrix, explode, time) {
    packageBatch.reset();
    const substrate = [0.075, 0.12, 0.082];
    const interposer = [0.18, 0.29, 0.16];
    const die = [0.055, 0.095, 0.065];
    const hbm = [0.09, 0.15, 0.105];
    const metal = [0.38, 0.45, 0.34];

    addBox(packageBatch, matrix, [0, -0.52 - explode * 0.82, 0], [12, 0.42, 10], substrate, 0.02);
    addBox(packageBatch, matrix, [0, -0.22 - explode * 0.28, 0], [10.9, 0.16, 8.9], interposer, 0.08);
    addBox(packageBatch, matrix, [0, -0.06 - explode * 0.02, 0], [11.35, 0.08, 9.35], [0.12, 0.2, 0.12], 0.03);

    for (const side of [-1, 1]) {
      addBox(packageBatch, matrix, [side * (2.3 + explode * 0.36), 0.27 + explode * 1.18, 0], [4.35, 0.34, 7.0], die, 0.1);
      addBox(packageBatch, matrix, [side * (2.3 + explode * 0.36), 0.455 + explode * 1.18, 0], [4.08, 0.025, 6.72], [0.1, 0.17, 0.11], 0.16);
      addLocalLine([side * 2.3 - 2.17, 0.48 + explode * 1.18, -3.5], [side * 2.3 + 2.17, 0.48 + explode * 1.18, -3.5], [0.62, 0.88, 0.38], 0.55, matrix);
      addLocalLine([side * 2.3 - 2.17, 0.48 + explode * 1.18, 3.5], [side * 2.3 + 2.17, 0.48 + explode * 1.18, 3.5], [0.62, 0.88, 0.38], 0.55, matrix);
      const cacheCenter = side * (2.3 + explode * 0.36);
      for (const cacheZ of [-2.3, 0, 2.3]) {
        addLocalLine([cacheCenter - 1.95, 0.5 + explode * 1.18, cacheZ], [cacheCenter + 1.95, 0.5 + explode * 1.18, cacheZ], [0.42, 0.82, 0.78], 0.28, matrix);
      }
    }

    for (let i = 0; i < hbmLocal.length; i++) {
      const [x, z] = hbmLocal[i];
      for (let layer = 0; layer < 7; layer++) {
        addBox(packageBatch, matrix, [x, 0.12 + layer * 0.085 + explode * 0.78, z], [1.12, 0.07, 1.5], layer === 6 ? metal : hbm, layer === 6 ? 0.08 : 0.02);
      }
    }

    for (let i = 0; i < 22; i++) {
      const side = i % 4;
      let x, z;
      if (side === 0) { x = -5.2 + (i / 22) * 10.4; z = -4.72; }
      else if (side === 1) { x = 5.2; z = -4.2 + (i / 22) * 8.4; }
      else if (side === 2) { x = -5.2 + (i / 22) * 10.4; z = 4.72; }
      else { x = -5.2; z = -4.2 + (i / 22) * 8.4; }
      addBox(packageBatch, matrix, [x, -0.18, z], [0.22, 0.14, 0.14], i % 5 === 0 ? [0.38, 0.25, 0.13] : metal, 0.02);
    }

    const seamY = 0.49 + explode * 1.18;
    addLocalLine([0, seamY, -3.5], [0, seamY, 3.5], [0.75, 1, 0.46], 0.9, matrix);
    for (let i = 0; i < 18; i++) {
      const z = -3.2 + i * 0.37;
      addLocalLine([-0.32, seamY, z], [0.32, seamY, z + 0.08], [0.55, 0.85, 0.44], 0.5, matrix);
    }
  }

  function buildTray(matrix, opacity, time) {
    trayBatch.reset();
    if (opacity < 0.015) return;
    const board = [0.055, 0.085, 0.068];
    const metal = [0.19, 0.25, 0.19];
    const gpu = [0.07, 0.12, 0.08];
    addBox(trayBatch, matrix, [0, -0.72, 0], [18, 0.32, 12], board, 0.02);
    addBox(trayBatch, matrix, [0, -0.52, 0], [17.3, 0.08, 11.3], [0.12, 0.19, 0.13], 0.04);

    const slots = [];
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 4; col++) slots.push([-6 + col * 4, -3.75 + row * 7.5]);
    }
    for (let i = 1; i < slots.length; i++) {
      const [x, z] = slots[i];
      addBox(trayBatch, matrix, [x, -0.31, z], [2.7, 0.16, 2.25], [0.13, 0.2, 0.14], 0.03);
      addBox(trayBatch, matrix, [x - 0.58, -0.17, z], [0.95, 0.13, 1.65], gpu, 0.08);
      addBox(trayBatch, matrix, [x + 0.58, -0.17, z], [0.95, 0.13, 1.65], gpu, 0.08);
      addBox(trayBatch, matrix, [x, -0.08, z - 0.92], [2.25, 0.12, 0.25], metal, 0.04);
      addBox(trayBatch, matrix, [x, -0.08, z + 0.92], [2.25, 0.12, 0.25], metal, 0.04);
      addBox(trayBatch, matrix, [x, -0.02, z], [2.35, 0.035, 1.95], [0.12, 0.28, 0.27], 0.12);
    }

    for (const x of [-2.2, 2.2]) {
      addBox(trayBatch, matrix, [x, -0.27, 0], [3.0, 0.22, 2.3], [0.16, 0.19, 0.14], 0.03);
      addBox(trayBatch, matrix, [x, -0.1, 0], [2.55, 0.08, 1.9], [0.29, 0.32, 0.23], 0.05);
      for (let j = 0; j < 6; j++) {
        addBox(trayBatch, matrix, [x - 1.05 + j * 0.42, -0.02, 0], [0.22, 0.06, 1.5], [0.09, 0.14, 0.1], 0.03);
      }
    }

    for (let i = 0; i < 10; i++) {
      addBox(trayBatch, matrix, [-7.8 + i * 1.72, -0.42, 5.45], [0.8, 0.18, 0.32], i % 3 === 0 ? [0.38, 0.24, 0.12] : metal, 0.04);
    }

    addLocalLine([-8.4, -0.48, -5.4], [8.4, -0.48, -5.4], [0.45, 0.82, 0.3], 0.5, matrix);
    addLocalLine([-8.4, -0.48, 5.4], [8.4, -0.48, 5.4], [0.45, 0.82, 0.3], 0.5, matrix);

    const nvlinks = [[0,1],[1,2],[2,3],[4,5],[5,6],[6,7],[0,4],[1,5],[2,6],[3,7],[0,5],[3,4]];
    for (let i = 0; i < nvlinks.length; i++) {
      const a = slots[nvlinks[i][0]], b = slots[nvlinks[i][1]];
      addLocalLine([a[0], -0.035, a[1]], [b[0], -0.035, b[1]], i % 3 === 0 ? [0.46, 0.86, 0.8] : [0.58, 0.94, 0.34], 0.42, matrix);
      const t = fract(time * 0.34 + i * 0.173);
      utilityBatch.add([lerp(a[0], b[0], t), 0.02, lerp(a[1], b[1], t)], i % 3 === 0 ? [0.48, 0.88, 0.84] : [0.68, 0.98, 0.4], i * 0.67, 0.1);
    }
    for (const slotIndex of [1, 2, 5, 6]) {
      const a = slots[slotIndex];
      addLocalLine([a[0], -0.02, a[1]], [0, -0.02, 0], [0.42, 0.8, 0.74], 0.22, matrix);
      const t = fract(time * 0.29 + slotIndex * 0.19);
      utilityBatch.add([lerp(a[0], 0, t), 0.03, lerp(a[1], 0, t)], [0.48, 0.88, 0.84], slotIndex * 0.71, 0.09);
    }
  }

  function buildRack(matrix, opacity, time, pulse) {
    rackBatch.reset();
    if (opacity < 0.015) return;
    const frame = [0.16, 0.21, 0.17];
    const tray = [0.065, 0.095, 0.075];
    const front = [0.12, 0.18, 0.12];

    for (const x of [-7, 7]) {
      for (const z of [-6, 6]) addBox(rackBatch, matrix, [x, 13, z], [0.38, 26, 0.38], frame, 0.04);
    }
    for (const y of [0.2, 25.8]) {
      for (const z of [-6, 6]) addBox(rackBatch, matrix, [0, y, z], [14.4, 0.4, 0.4], frame, 0.03);
      for (const x of [-7, 7]) addBox(rackBatch, matrix, [x, y, 0], [0.4, 0.4, 12.4], frame, 0.03);
    }

    for (let i = 0; i < 18; i++) {
      const y = 1.25 + i * 1.34;
      addBox(rackBatch, matrix, [0, y, 0.4], [12.6, 0.82, 10.4], tray, 0.02);
      addBox(rackBatch, matrix, [0, y, 5.72], [12.2, 0.64, 0.18], front, 0.03);
      addBox(rackBatch, matrix, [-4.9, y, 5.84], [1.7, 0.055, 0.04], [0.54, 0.9, 0.31], 0.75);
      addBox(rackBatch, matrix, [4.75, y, 5.84], [0.28, 0.12, 0.04], [0.45, 0.78, 0.4], 0.65);
    }

    for (let i = 0; i < 9; i++) {
      const y = 2.0 + i * 2.55;
      addBox(rackBatch, matrix, [0, y, -4.6], [12.2, 1.25, 2.1], [0.08, 0.13, 0.1], 0.03);
      addBox(rackBatch, matrix, [0, y, -3.48], [10.8, 0.08, 0.05], [0.32, 0.63, 0.56], 0.55);
    }

    addBox(rackBatch, matrix, [-7.45, 12.8, 5.2], [0.18, 24.8, 0.18], [0.24, 0.52, 0.2], 0.22);
    addBox(rackBatch, matrix, [7.45, 12.8, 5.2], [0.18, 24.8, 0.18], [0.18, 0.43, 0.42], 0.28);
    addBox(rackBatch, matrix, [0, 0.62, 5.5], [3.1, 1.0, 1.1], [0.34, 0.22, 0.11], 0.16);

    for (let i = 0; i < 18; i++) {
      const y = 1.25 + i * 1.34;
      addLocalLine([-6.1, y, 5.86], [6.1, y, 5.86], [0.42, 0.78, 0.28], 0.2, matrix);
    }
    addLocalLine([-7.45, 0.5, 5.2], [-7.45, 25.2, 5.2], [0.55, 0.95, 0.32], 0.75, matrix);
    addLocalLine([7.45, 0.5, 5.2], [7.45, 25.2, 5.2], [0.45, 0.86, 0.82], 0.78, matrix);
    addLocalLine([6.25, 1.0, 5.92], [6.25, 25.1, 5.92], [0.42, 0.8, 0.76], 0.5, matrix);
    for (let i = 0; i < 18; i++) {
      const y = 1.25 + i * 1.34;
      addLocalLine([6.25, y, 5.92], [4.75, y, 5.92], [0.42, 0.8, 0.76], 0.32, matrix);
    }
    for (let i = 0; i < 9; i++) {
      const y = 2.0 + i * 2.55;
      addLocalLine([6.25, y, 5.92], [5.7, y, -3.48], [0.38, 0.72, 0.7], 0.18, matrix);
    }

    for (let i = 0; i < 42; i++) {
      const phase = fract(i / 42 + time * 0.18);
      const coolant = i % 2 === 0;
      const t = coolant ? 1 - phase : phase;
      utilityBatch.add([coolant ? 7.45 : -7.45, 0.6 + t * 24.5, 5.2], coolant ? [0.42, 0.86, 0.82] : [0.65, 0.96, 0.36], i * 0.73, 0.11);
    }

    const wave = pulse;
    for (let i = 0; i < 18; i++) {
      const y = 1.25 + i * 1.34;
      const a = 0.18 + wave * (0.5 + 0.5 * Math.sin(i * 0.8 - time * 4));
      addLocalLine([-5.8, y, 5.9], [5.8, y, 5.9], [0.64, 0.98, 0.4], a, matrix);
    }
  }

  function buildHall(matrix, opacity, time, pulseAge) {
    hallBatch.reset();
    if (opacity < 0.015) return;
    addBox(hallBatch, matrix, [0, -0.35, -4], [122, 0.3, 100], [0.028, 0.043, 0.034], 0);

    for (let i = 0; i < rackPositions.length; i++) {
      const [x, , z] = rackPositions[i];
      const selected = i === state.pulseRack;
      addBox(hallBatch, matrix, [x, 12, z], [12, 24, 10], [0.045, 0.07, 0.055], 0.01);
      addBox(hallBatch, matrix, [x, 12, z + 5.08], [10.8, 21.8, 0.16], [0.075, 0.11, 0.08], 0.02);
      addBox(hallBatch, matrix, [x - 3.6, 12, z + 5.18], [0.16, 20.5, 0.05], selected ? [0.66, 0.98, 0.38] : [0.27, 0.52, 0.2], selected ? 0.9 : 0.32);
      addBox(hallBatch, matrix, [x, 24.25, z], [10.5, 0.18, 8.5], [0.12, 0.2, 0.12], 0.08);
      if (selected) addBox(hallBatch, matrix, [x, 0.3, z + 5.3], [11.5, 0.08, 0.08], [0.62, 0.95, 0.36], 0.9);
    }

    for (const edge of networkEdges) {
      const a = rackPositions[edge[0]], b = rackPositions[edge[1]];
      const selected = edge[0] === state.pulseRack || edge[1] === state.pulseRack;
      const shimmerTime = pulseAge < 4 ? pulseAge : time;
      const alpha = selected ? 0.52 + 0.42 * Math.sin(shimmerTime * 5) ** 2 : 0.17;
      lineBatch.add([a[0], 0.08, a[2] + 5.6], [b[0], 0.08, b[2] + 5.6], selected ? [0.52, 0.9, 0.32] : [0.22, 0.42, 0.24], alpha);
    }

    for (let row = 0; row < 5; row++) {
      const z = (row - 2) * 16 - 4;
      lineBatch.add([-52, 0.05, z + 6], [52, 0.05, z + 6], [0.25, 0.48, 0.28], 0.18);
    }

    if (pulseAge < 4) {
      for (let i = 0; i < networkEdges.length; i++) {
        const [aIndex, bIndex] = networkEdges[i];
        const a = rackPositions[aIndex], b = rackPositions[bIndex];
        const t = fract(pulseAge * 0.55 - i * 0.037);
        utilityBatch.add([lerp(a[0], b[0], t), 0.22, lerp(a[2] + 5.6, b[2] + 5.6, t)], [0.63, 0.98, 0.38], i * 0.61, 0.14);
      }
    }
  }

  function buildCompute(matrix, opacity, time, supplyL, supplyR) {
    computeBatch.reset();
    if (opacity < 0.01) return;
    for (const point of computePoints) computeBatch.add(point.p, point.c, point.seed, point.size);
    const clusterVisibility = smoothstep(1.82, 2.08, state.progress) * (1 - smoothstep(2.38, 2.68, state.progress));
    if (clusterVisibility > 0.01) {
      for (const side of [-1, 1]) {
        const centerX = side * 2.3;
        for (let row = 0; row < 6; row++) {
          for (let col = 0; col < 4; col++) {
            const x0 = centerX - 2.08 + col * 1.04;
            const x1 = x0 + 1.04;
            const z0 = -3.35 + row * 1.12;
            const z1 = z0 + 1.12;
            const y = 1.08;
            addLocalLine([x0, y, z0], [x1, y, z0], [0.46, 0.84, 0.32], 0.16 * clusterVisibility, matrix);
            addLocalLine([x1, y, z0], [x1, y, z1], [0.46, 0.84, 0.32], 0.16 * clusterVisibility, matrix);
            addLocalLine([x1, y, z1], [x0, y, z1], [0.46, 0.84, 0.32], 0.16 * clusterVisibility, matrix);
            addLocalLine([x0, y, z1], [x0, y, z0], [0.46, 0.84, 0.32], 0.16 * clusterVisibility, matrix);
          }
        }
      }
    }
  }

  function buildFlow(matrix, time, supply) {
    flowBatch.reset();
    const speed = 0.11 + supply * 0.2;
    const count = Math.floor(36 + supply * 76);
    for (let pathIndex = 0; pathIndex < flowPaths.length; pathIndex++) {
      const path = flowPaths[pathIndex];
      for (let segment = 0; segment < path.length - 1; segment++) {
        addLocalLine(path[segment], path[segment + 1], segment > 2 ? [0.48, 0.86, 0.78] : [0.52, 0.9, 0.34], 0.2 + supply * 0.18, matrix);
      }
    }
    for (let i = 0; i < count; i++) {
      const path = flowPaths[i % flowPaths.length];
      const t = fract(i * 0.173 + time * speed + state.progress * 0.65);
      const outbound = i % 3 !== 0;
      const pathT = outbound ? t : 1 - t;
      const p = samplePolyline(path, pathT);
      flowBatch.add(p, outbound ? [0.66, 0.98, 0.39] : [0.43, 0.86, 0.82], i * 0.71, outbound ? 0.12 : 0.095);
    }
    for (let segment = 0; segment < seamFlowPath.length - 1; segment++) {
      addLocalLine(seamFlowPath[segment], seamFlowPath[segment + 1], [0.72, 1, 0.48], 0.52, matrix);
    }
    for (let i = 0; i < 30; i++) {
      const t = fract(i * 0.137 + time * (0.18 + supply * 0.24) + state.progress * 0.42);
      const pathT = i % 2 ? t : 1 - t;
      const p = samplePolyline(seamFlowPath, pathT);
      flowBatch.add(p, i % 2 ? [0.74, 1, 0.48] : [0.48, 0.88, 0.84], 40 + i * 0.73, 0.135);
    }
  }

  function samplePolyline(points, t) {
    const scaled = clamp(t) * (points.length - 1);
    const index = Math.min(points.length - 2, Math.floor(scaled));
    const local = scaled - index;
    const a = points[index], b = points[index + 1];
    return [lerp(a[0], b[0], local), lerp(a[1], b[1], local), lerp(a[2], b[2], local)];
  }

  function buildTensor(matrix, time, tension) {
    tensorBatch.reset();
    const cols = 25, rows = 19;
    const xMin = -5.25, xMax = 5.25, zMin = -4.25, zMax = 4.25;
    const amplitude = 0.12 + tension * 0.72;
    const wave = (x, z) => 1.32 + Math.sin(x * 1.25 + time * 1.9) * Math.cos(z * 1.1 - time * 1.35) * amplitude;

    for (let i = 0; i < cols; i++) {
      const x = lerp(xMin, xMax, i / (cols - 1));
      for (let j = 0; j < 34; j++) {
        const z0 = lerp(zMin, zMax, j / 34);
        const z1 = lerp(zMin, zMax, (j + 1) / 34);
        const a = [x, wave(x, z0), z0], b = [x, wave(x, z1), z1];
        lineBatch.add(transformPoint(matrix, a), transformPoint(matrix, b), i % 5 === 0 ? [0.7, 0.98, 0.44] : [0.32, 0.66, 0.3], i % 5 === 0 ? 0.7 : 0.34);
      }
    }
    for (let j = 0; j < rows; j++) {
      const z = lerp(zMin, zMax, j / (rows - 1));
      for (let i = 0; i < 42; i++) {
        const x0 = lerp(xMin, xMax, i / 42);
        const x1 = lerp(xMin, xMax, (i + 1) / 42);
        const a = [x0, wave(x0, z), z], b = [x1, wave(x1, z), z];
        lineBatch.add(transformPoint(matrix, a), transformPoint(matrix, b), j % 4 === 0 ? [0.55, 0.87, 0.8] : [0.35, 0.58, 0.48], j % 4 === 0 ? 0.58 : 0.28);
      }
    }
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const x = lerp(xMin, xMax, i / (cols - 1));
        const z = lerp(zMin, zMax, j / (rows - 1));
        tensorBatch.add([x, wave(x, z), z], (i + j) % 7 === 0 ? [0.78, 1, 0.53] : [0.36, 0.7, 0.42], i * 0.37 + j * 0.71, 0.052);
      }
    }
    for (let i = 0; i < 52; i++) {
      const horizontal = i % 2 === 0;
      const t = fract(i * 0.193 + time * 0.24);
      const x = horizontal ? lerp(xMin, xMax, t) : lerp(xMin, xMax, (i % cols) / (cols - 1));
      const z = horizontal ? lerp(zMin, zMax, (i % rows) / (rows - 1)) : lerp(zMin, zMax, t);
      tensorBatch.add([x, wave(x, z) + 0.03, z], horizontal ? [0.72, 1, 0.46] : [0.5, 0.9, 0.84], i * 0.83, 0.115);
    }
  }

  function renderScene() {
    const p = state.progress;
    const time = p * 12;
    const camera = sampleCamera(p);
    const view = lookAt(camera.eye, camera.target, [0, 1, 0]);
    const projection = perspective(camera.fov * Math.PI / 180, innerWidth / innerHeight, 0.05, 260);
    const viewProj = multiply(projection, view);

    const pointerLight = [
      camera.eye[0] + (state.pointerX - 0.5) * 12,
      camera.eye[1] + (0.5 - state.pointerY) * 9,
      camera.eye[2] + 3
    ];

    packageBatch.reset();
    trayBatch.reset();
    rackBatch.reset();
    hallBatch.reset();
    lineBatch.reset();
    computeBatch.reset();
    flowBatch.reset();
    utilityBatch.reset();
    dustBatch.reset();
    tensorBatch.reset();

    let gpuScale = 1;
    let gpuPosition = [0, 0, 0];
    if (p > 5.85 && p < 6.3) {
      const t = smoothstep(5.85, 6.3, p);
      gpuScale = lerp(1, 0.22, t);
      gpuPosition = [lerp(0, -6, t), lerp(0, -0.25, t), lerp(0, -3.75, t)];
    } else if (p >= 6.3 && p < 6.72) {
      gpuScale = 0.22;
      gpuPosition = [-6, -0.25, -3.75];
    } else if (p >= 6.72 && p <= 7) {
      const t = smoothstep(6.72, 7, p);
      gpuScale = lerp(0.22, 1, t);
      gpuPosition = [lerp(-6, 0, t), lerp(-0.25, 0, t), lerp(-3.75, 0, t)];
    }

    const floatY = Math.sin((p % 7) * TAU) * 0.045 * (1 - smoothstep(5.7, 6.1, p) + smoothstep(6.75, 7, p));
    const packageMatrix = compose(
      [gpuPosition[0], gpuPosition[1] + floatY, gpuPosition[2]],
      [state.orbitPitch, state.orbitYaw, 0],
      [gpuScale, gpuScale, gpuScale]
    );

    buildPackage(packageMatrix, state.explode, time);

    const trayOpacity = smoothstep(5.82, 6.18, p) * (1 - smoothstep(6.68, 6.94, p));
    const rackOpacity = smoothstep(6.22, 6.5, p) * (1 - smoothstep(6.76, 6.95, p));
    const hallOpacity = smoothstep(6.5, 6.75, p) * (1 - smoothstep(6.84, 6.98, p));
    const trayMatrix = identity();
    buildTray(trayMatrix, trayOpacity, time);

    let pulseAge = state.exporting ? (p - 6.18) * 2.2 : (state.visualTime - state.pulseStart);
    if (pulseAge < 0) pulseAge = 100;
    const pulse = pulseAge < 4 ? Math.exp(-pulseAge * 0.6) * (0.55 + 0.45 * Math.sin(pulseAge * 5) ** 2) : 0;
    buildRack(identity(), rackOpacity, time, pulse);
    buildHall(identity(), hallOpacity, time, pulseAge);

    const mapOpacity = Math.max(
      smoothstep(0.34, 0.82, p) * (1 - smoothstep(1.34, 1.82, p)),
      smoothstep(3.5, 3.92, p) * (1 - smoothstep(4.88, 5.12, p))
    ) * 0.96;
    const computeOpacity = bell(p, 2.28, 0.94);
    const supplyR = 1;
    const supplyL = lerp(0.08, 1, smoothstep(3.28, 3.7, p));
    buildCompute(packageMatrix, computeOpacity, time, supplyL, supplyR);

    const flowOpacity = bell(p, 3.38, 0.62);
    if (flowOpacity > 0.01) buildFlow(packageMatrix, time, supplyL);

    const tensorOpacity = bell(p, 5.34, 0.62);
    if (tensorOpacity > 0.01) buildTensor(packageMatrix, time, state.tensor + state.tensorImpulse);

    for (const point of dust) dustBatch.add(point.p, point.c, point.seed, point.size);

    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    gl.clearColor(0.018, 0.027, 0.021, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.depthMask(true);

    drawInstances(hallBatch, hallOpacity, viewProj, camera, pointerLight);
    drawInstances(rackBatch, rackOpacity, viewProj, camera, pointerLight);
    drawInstances(trayBatch, trayOpacity, viewProj, camera, pointerLight);
    drawInstances(packageBatch, 1, viewProj, camera, pointerLight);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    const lineOpacity = Math.max(
      Math.max(bell(p, 0.0, 0.9), bell(p, 7.0, 0.9)) * 0.55,
      computeOpacity * 0.45,
      flowOpacity * 0.9,
      tensorOpacity * 0.95,
      trayOpacity * 0.65,
      rackOpacity * 0.5,
      hallOpacity * 0.5
    );
    drawLines(Math.max(0.01, lineOpacity), viewProj, camera);

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    let quant = 64;
    let reveal = 0;
    if (p > 3.75 && p < 5.0) {
      quant = lerp(48, 4, smoothstep(4.02, 4.64, p));
      reveal = smoothstep(4.58, 4.96, p);
    }
    const mapModel = multiply(packageMatrix, compose([0, 1.01 + state.explode * 1.18, 0], [0, 0, 0], [12, 1, 10]));
    drawMap(mapModel, viewProj, camera, time, quant, reveal, state.precision, mapOpacity);

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    drawParticles(dustBatch, 0, identity(), 0.55, viewProj, camera, Math.sin((p % 7) * TAU) * 2);
    drawParticles(computeBatch, 1, packageMatrix, computeOpacity, viewProj, camera, time, supplyL, supplyR);
    drawParticles(flowBatch, 2, packageMatrix, flowOpacity, viewProj, camera, time);
    drawParticles(utilityBatch, 2, identity(), Math.max(trayOpacity, rackOpacity, hallOpacity), viewProj, camera, time);
    drawParticles(tensorBatch, 3, packageMatrix, tensorOpacity, viewProj, camera, time);
    gl.depthMask(true);

    drawArt(p, camera, viewProj, packageMatrix, pulseAge);
    return { camera, viewProj, packageMatrix, pulseAge };
  }

  // ---------- 2D layer ----------
  function drawArt(p, camera, viewProj, packageMatrix, pulseAge) {
    const w = innerWidth, h = innerHeight;
    ctx.setTransform(artCanvas.width / w, 0, 0, artCanvas.height / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    const openingWeight = Math.max(1 - smoothstep(0.35, 0.85, p), smoothstep(6.7, 7, p));
    if (openingWeight > 0.01) drawOpeningMarks(openingWeight, p, camera, viewProj, packageMatrix);

    const mapWeight = bell(p, 1.15, 0.62);
    if (mapWeight > 0.01) drawSurveyMarks(mapWeight, p, camera, viewProj, packageMatrix);

    const computeWeight = bell(p, 2.28, 0.78);
    if (computeWeight > 0.01) drawTaskFragments(computeWeight, p, camera, viewProj, packageMatrix);

    const precisionWeight = bell(p, 4.35, 0.62);
    if (precisionWeight > 0.01) drawPrecisionMarks(precisionWeight, p);

    const tensorWeight = bell(p, 5.34, 0.6);
    if (tensorWeight > 0.01) drawInference(tensorWeight, p);

    const hallWeight = bell(p, 6.68, 0.38);
    if (hallWeight > 0.01) drawPulseMarker(hallWeight, p, camera, viewProj, pulseAge);

    if (state.pointerActive) drawPointer(p);
    ctx.restore();
  }

  function drawOpeningMarks(weight, p, camera, viewProj, packageMatrix) {
    const corners = [
      [-6, 0.5, -5], [6, 0.5, -5], [6, 0.5, 5], [-6, 0.5, 5]
    ].map((point) => projectPoint(viewProj, transformPoint(packageMatrix, point), camera.offset));
    const minX = Math.min(...corners.map((v) => v.x));
    const maxX = Math.max(...corners.map((v) => v.x));
    const minY = Math.min(...corners.map((v) => v.y));
    const maxY = Math.max(...corners.map((v) => v.y));
    const pad = Math.max(18, (maxX - minX) * 0.045);
    const x0 = minX - pad, x1 = maxX + pad, y0 = minY - pad, y1 = maxY + pad;
    const length = Math.max(12, (x1 - x0) * 0.045);
    ctx.strokeStyle = `rgba(183,245,107,${0.28 * weight})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0, y0 + length); ctx.lineTo(x0, y0); ctx.lineTo(x0 + length, y0);
    ctx.moveTo(x1 - length, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + length);
    ctx.moveTo(x1, y1 - length); ctx.lineTo(x1, y1); ctx.lineTo(x1 - length, y1);
    ctx.moveTo(x0 + length, y1); ctx.lineTo(x0, y1); ctx.lineTo(x0, y1 - length);
    ctx.stroke();

    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const radius = Math.max(x1 - x0, y1 - y0) * 0.62;
    ctx.strokeStyle = `rgba(142,217,207,${0.08 * weight})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, radius, radius * 0.34, -0.18 + Math.sin((p % 7) * TAU) * 0.12, 0, TAU);
    ctx.stroke();
  }

  function drawSurveyMarks(weight, p, camera, viewProj, packageMatrix) {
    const center = projectPoint(viewProj, transformPoint(packageMatrix, [0, 1.05, 0]), camera.offset);
    const radius = Math.min(innerWidth, innerHeight) * 0.23;
    ctx.strokeStyle = `rgba(183,245,107,${0.18 * weight})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, -0.35 + p * 0.12, 1.45 + p * 0.12);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius * 0.72, 2.1 - p * 0.1, 4.8 - p * 0.1);
    ctx.stroke();

    const scan = fract(p * 1.7);
    const x = center.x - radius + scan * radius * 2;
    const gradient = ctx.createLinearGradient(x - 30, 0, x + 30, 0);
    gradient.addColorStop(0, 'rgba(183,245,107,0)');
    gradient.addColorStop(0.5, `rgba(183,245,107,${0.2 * weight})`);
    gradient.addColorStop(1, 'rgba(183,245,107,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(x - 30, center.y - radius * 0.72, 60, radius * 1.44);
  }

  function drawTaskFragments(weight, p, camera, viewProj, packageMatrix) {
    const w = innerWidth, h = innerHeight;
    const cx = w * 0.64, cy = h * 0.51;
    for (let i = 0; i < taskSeeds.length; i++) {
      const seed = taskSeeds[i];
      const targetLocal = computePoints[seed.target].p;
      const target = projectPoint(viewProj, transformPoint(packageMatrix, targetLocal), camera.offset);
      const t = fract((p - 2) * 1.55 + seed.delay);
      const startX = cx + Math.cos(seed.angle) * Math.max(w, h) * 0.72;
      const startY = cy + Math.sin(seed.angle) * Math.max(w, h) * 0.72;
      const bend = Math.sin(seed.angle * 2.3) * 120;
      const x = lerp(startX, target.x, t) + Math.sin(t * Math.PI) * bend;
      const y = lerp(startY, target.y, t) - Math.sin(t * Math.PI) * 70;
      const alpha = Math.sin(t * Math.PI) * weight;
      const size = seed.size * (1 - t * 0.55);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(seed.spin + t * 2.4);
      ctx.fillStyle = `rgba(183,245,107,${alpha * 0.72})`;
      ctx.fillRect(-size / 2, -size / 2, size, size);
      ctx.strokeStyle = `rgba(233,244,222,${alpha * 0.34})`;
      ctx.lineWidth = 1;
      ctx.strokeRect(-size / 2, -size / 2, size, size);
      ctx.restore();
    }
  }

  function drawPrecisionMarks(weight, p) {
    const h = innerHeight;
    const rect = precisionControl.getBoundingClientRect();
    const x = rect.left + state.precision * rect.width;
    const top = h * 0.25, bottom = h * 0.76;
    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    gradient.addColorStop(0, 'rgba(183,245,107,0)');
    gradient.addColorStop(0.18, `rgba(183,245,107,${0.5 * weight})`);
    gradient.addColorStop(0.82, `rgba(183,245,107,${0.5 * weight})`);
    gradient.addColorStop(1, 'rgba(183,245,107,0)');
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, top); ctx.lineTo(x, bottom);
    ctx.stroke();
    ctx.fillStyle = `rgba(183,245,107,${0.7 * weight})`;
    ctx.fillRect(x - 2, top + (bottom - top) * 0.5 - 2, 4, 4);
  }

  function drawInference(weight, p) {
    const w = innerWidth, h = innerHeight;
    const input = '让光穿过硅';
    const output = '光成为回答';
    const fontSize = clamp(w * 0.011, 14, 25);
    const inputX = w * 0.1, outputX = w * 0.67, y = h * 0.73;
    const local = clamp(p - 5, 0, 1);
    ctx.font = `500 ${fontSize}px "Noto Sans SC", "Microsoft YaHei", sans-serif`;
    ctx.textBaseline = 'middle';

    for (let i = 0; i < input.length; i++) {
      const tokenT = clamp(local * 2.2 - i * 0.11);
      const sx = inputX + i * fontSize * 1.45;
      const tx = w * 0.48 + (i - 1.5) * 18;
      const ty = h * 0.52 + Math.sin(i * 1.7) * 34;
      const x = lerp(sx, tx, smoothstep(0, 0.62, tokenT));
      const yy = lerp(y, ty, smoothstep(0, 0.62, tokenT)) - Math.sin(tokenT * Math.PI) * 60;
      const alpha = (1 - smoothstep(0.58, 0.9, tokenT)) * weight;
      const size = fontSize * (1 - tokenT * 0.48);
      ctx.strokeStyle = `rgba(183,245,107,${alpha * 0.66})`;
      ctx.lineWidth = 1;
      ctx.strokeRect(x - size * 0.62, yy - size * 0.62, size * 1.24, size * 1.24);
      ctx.fillStyle = `rgba(233,244,222,${alpha})`;
      ctx.fillText(input[i], x - size * 0.42, yy);
    }

    const outputAlpha = smoothstep(0.55, 0.92, local) * weight;
    for (let i = 0; i < output.length; i++) {
      const x = outputX + i * fontSize * 1.45;
      const rise = (1 - smoothstep(0.55 + i * 0.045, 0.92 + i * 0.02, local)) * 18;
      ctx.fillStyle = `rgba(215,255,154,${outputAlpha})`;
      ctx.fillText(output[i], x, y - rise);
      ctx.fillStyle = `rgba(183,245,107,${outputAlpha * 0.32})`;
      ctx.fillRect(x, y + fontSize * 0.9 - rise, fontSize * 0.8, 1);
    }
  }

  function drawPulseMarker(weight, p, camera, viewProj, pulseAge) {
    const rack = rackPositions[state.pulseRack];
    const point = projectPoint(viewProj, [rack[0], 12, rack[2] + 5.2], camera.offset);
    const age = clamp(pulseAge, 0, 4);
    const radius = 12 + age * 38;
    ctx.strokeStyle = `rgba(183,245,107,${(1 - age / 4) * 0.7 * weight})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = `rgba(142,217,207,${0.36 * weight})`;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 7, 0, TAU);
    ctx.stroke();
  }

  function drawPointer(p) {
    const interactive = p < 0.8 || (p > 0.8 && p < 1.6) || (p > 3.8 && p < 5.8) || (p > 6.0 && p < 6.9);
    if (!interactive) return;
    const x = state.pointerX * innerWidth, y = state.pointerY * innerHeight;
    ctx.strokeStyle = 'rgba(183,245,107,.42)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 20, y); ctx.lineTo(x - 9, y);
    ctx.moveTo(x + 9, y); ctx.lineTo(x + 20, y);
    ctx.moveTo(x, y - 20); ctx.lineTo(x, y - 9);
    ctx.moveTo(x, y + 9); ctx.lineTo(x, y + 20);
    ctx.stroke();
  }

  // ---------- UI ----------
  const copyElements = $$('.chapter-copy');
  const navItems = $$('.nav-item');
  const explodeButton = $('#explode-button');
  const precisionControl = $('#precision-control');
  const precisionRange = $('#precision-range');
  const precisionEdge = $('.precision-edge');
  const tensorButton = $('#tensor-button');
  const pulseButton = $('#pulse-button');
  const progressFill = $('#progress-fill');
  const chapterReadout = $('#chapter-readout');
  const chapterName = $('#chapter-name');
  const interactionHint = $('#interaction-hint');

  function updateUI(p) {
    for (let i = 0; i < copyElements.length; i++) {
      const element = copyElements[i];
      let opacity;
      if (i === 0) opacity = 1 - smoothstep(0.34, 0.58, p);
      else if (i === 1) opacity = smoothstep(0.62, 0.92, p) * (1 - smoothstep(1.34, 1.64, p));
      else if (i === 7) opacity = smoothstep(6.74, 7, p) * 0.42;
      else if (i === 4) opacity = smoothstep(3.52, 3.92, p) * (1 - smoothstep(4.36, 4.7, p));
      else if (i === 5) opacity = smoothstep(4.78, 5.04, p) * (1 - smoothstep(5.36, 5.66, p));
      else opacity = smoothstep(i - 0.48, i - 0.08, p) * (1 - smoothstep(i + 0.34, i + 0.64, p));
      element.style.opacity = opacity.toFixed(3);
      element.setAttribute('aria-hidden', i === 7 || opacity < 0.08 ? 'true' : 'false');
      element.style.transform = `translate3d(0,${((p - i) * -18).toFixed(2)}px,0)`;
    }

    const active = clamp(Math.round(p), 0, 7);
    navItems.forEach((item, index) => {
      item.classList.toggle('is-active', index === active);
      if (index === active) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    progressFill.style.width = `${(p / 7 * 100).toFixed(2)}%`;
    chapterReadout.textContent = `${String(active + 1).padStart(2, '0')} / 08`;
    chapterName.textContent = CHAPTERS[active];
    interactionHint.textContent = active === 6 && p < 6.42 ? '滚动拉远 · 观看链路连接' : HINTS[active];

    const showExplode = p < 0.78;
    explodeButton.classList.toggle('is-visible', showExplode);
    explodeButton.setAttribute('aria-pressed', state.explodeTarget > 0.5 ? 'true' : 'false');
    $('.control-label', explodeButton).textContent = state.explodeTarget > 0.5 ? '装回封装' : '展开封装';

    const showPrecision = p > 3.72 && p < 4.9;
    precisionControl.classList.toggle('is-visible', showPrecision);
    precisionEdge.style.left = `${state.precision * 100}%`;

    const showTensor = p > 4.94 && p < 5.9;
    tensorButton.classList.toggle('is-visible', showTensor);

    const showPulse = p > 6.42 && p < 6.92;
    pulseButton.classList.toggle('is-visible', showPulse);
  }

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    const w = Math.floor(innerWidth * dpr);
    const h = Math.floor(innerHeight * dpr);
    if (glCanvas.width !== w || glCanvas.height !== h) {
      glCanvas.width = w;
      glCanvas.height = h;
    }
    if (artCanvas.width !== w || artCanvas.height !== h) {
      artCanvas.width = w;
      artCanvas.height = h;
    }
  }

  function updateScroll() {
    if (state.exporting) return;
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    state.progress = clamp(scrollY / max) * 7;
  }

  function goToChapter(index) {
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    const target = clamp(index, 0, 7) / 7 * max;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      scrollTo(0, target);
      return;
    }
    state.navAnimation = {
      from: scrollY,
      to: target,
      start: performance.now(),
      duration: 1150
    };
  }

  function updateNavigationAnimation(now) {
    const animation = state.navAnimation;
    if (!animation) return;
    const t = clamp((now - animation.start) / animation.duration);
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    scrollTo(0, lerp(animation.from, animation.to, eased));
    if (t >= 1) state.navAnimation = null;
  }

  function triggerPulseAt(x, y) {
    let nearest = 0, nearestDistance = Infinity;
    const camera = sampleCamera(state.progress);
    const view = lookAt(camera.eye, camera.target, [0, 1, 0]);
    const projection = perspective(camera.fov * Math.PI / 180, innerWidth / innerHeight, 0.05, 260);
    const viewProj = multiply(projection, view);
    for (let i = 0; i < rackPositions.length; i++) {
      const rack = rackPositions[i];
      const point = projectPoint(viewProj, [rack[0], 12, rack[2] + 5.2], camera.offset);
      const distance = Math.hypot(point.x - x, point.y - y);
      if (distance < nearestDistance) { nearestDistance = distance; nearest = i; }
    }
    state.pulseRack = nearest;
    state.pulseStart = state.visualTime;
  }

  // ---------- Events ----------
  $$('[data-nav]').forEach((button) => {
    button.addEventListener('click', () => goToChapter(Number(button.dataset.nav)));
  });

  explodeButton.addEventListener('click', () => {
    state.explodeTarget = state.explodeTarget > 0.5 ? 0 : 1;
  });

  precisionRange.addEventListener('input', () => {
    state.precisionTarget = Number(precisionRange.value) / 100;
  });

  tensorButton.addEventListener('click', () => {
    state.tensorImpulse = 1;
    state.tensorTarget = Math.min(1, state.tensorTarget + 0.35);
  });

  pulseButton.addEventListener('click', () => {
    state.pulseRack = (state.pulseRack + 5) % rackPositions.length;
    state.pulseStart = state.visualTime;
  });

  window.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLInputElement) return;
    const key = event.key.toLowerCase();
    if (key === 'a' || key === 'd' || key === 'w' || key === 's') {
      event.preventDefault();
      if (key === 'a') state.orbitYawTarget -= 0.16;
      if (key === 'd') state.orbitYawTarget += 0.16;
      if (key === 'w') state.orbitPitchTarget = clamp(state.orbitPitchTarget - 0.1, -0.55, 0.65);
      if (key === 's') state.orbitPitchTarget = clamp(state.orbitPitchTarget + 0.1, -0.55, 0.65);
      return;
    }
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      goToChapter(clamp(Math.round(state.progress) + 1, 0, 7));
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      goToChapter(clamp(Math.round(state.progress) - 1, 0, 7));
    } else if (event.key === 'Home') {
      event.preventDefault();
      goToChapter(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      goToChapter(7);
    }
  });

  let pointerDown = null;
  window.addEventListener('pointerdown', (event) => {
    state.navAnimation = null;
    state.pointerActive = true;
    pointerDown = { x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: false, rotating: false };
    if (!event.target.closest('button, input, nav, a') && (state.progress < 0.8 || state.progress > 6.8)) {
      pointerDown.rotating = true;
    }
  });

  window.addEventListener('pointermove', (event) => {
    state.pointerX = event.clientX / innerWidth;
    state.pointerY = event.clientY / innerHeight;
    state.pointerActive = true;
    if (pointerDown) {
      const dx = event.clientX - pointerDown.lastX;
      const dy = event.clientY - pointerDown.lastY;
      if (Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y) > 4) pointerDown.moved = true;
      if (pointerDown.rotating) {
        state.orbitYawTarget += dx * 0.006;
        state.orbitPitchTarget = clamp(state.orbitPitchTarget + dy * 0.004, -0.55, 0.65);
      }
      pointerDown.lastX = event.clientX;
      pointerDown.lastY = event.clientY;
    }
    if (state.progress > 4.94 && state.progress < 5.9 && !pointerDown) {
      state.tensorTarget = clamp(Math.hypot(state.pointerX - 0.58, state.pointerY - 0.5) * 1.7, 0, 1);
    }
  });

  window.addEventListener('pointerup', (event) => {
    if (pointerDown && !pointerDown.moved && state.progress > 6.5 && state.progress < 6.9 && !event.target.closest('button, input, nav, a')) {
      triggerPulseAt(event.clientX, event.clientY);
    }
    pointerDown = null;
  });

  window.addEventListener('pointerleave', () => { state.pointerActive = false; });
  window.addEventListener('wheel', () => { state.navAnimation = null; }, { passive: true });
  window.addEventListener('touchstart', () => { state.navAnimation = null; }, { passive: true });
  window.addEventListener('resize', resize);
  window.addEventListener('scroll', updateScroll, { passive: true });

  // ---------- Export API ----------
  const EXPORT_DURATION = 64;
  const exportKeys = [
    [0, 0], [7, 0.65], [13, 1.35], [19, 2.25], [25, 3.25],
    [31, 4.25], [37, 5.25], [44, 6.25], [51, 6.65], [58, 6.92], [64, 7]
  ];

  function exportProgress(time, fps) {
    const endTime = EXPORT_DURATION - 1 / fps;
    const keys = exportKeys.slice(0, -1).concat([[endTime, 7]]);
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i], b = keys[i + 1];
      if (time >= a[0] && time <= b[0]) return lerp(a[1], b[1], (time - a[0]) / (b[0] - a[0]));
    }
    return 7;
  }

  window.videoExport = {
    runs: ['page'],
    async begin(run, options = {}) {
      if (run !== 'page') throw new Error('Unknown export run: ' + run);
      const fps = clamp(Number(options.fps) || 60, 1, 60);
      state.savedScroll = scrollY;
      state.savedInteraction = {
        explode: state.explode,
        explodeTarget: state.explodeTarget,
        precision: state.precision,
        precisionTarget: state.precisionTarget,
        orbitYaw: state.orbitYaw,
        orbitYawTarget: state.orbitYawTarget,
        orbitPitch: state.orbitPitch,
        orbitPitchTarget: state.orbitPitchTarget,
        tensor: state.tensor,
        tensorTarget: state.tensorTarget,
        tensorImpulse: state.tensorImpulse,
        pulseRack: state.pulseRack,
        pulseAge: state.visualTime - state.pulseStart
      };
      state.navAnimation = null;
      state.exporting = true;
      state.exportFps = fps;
      state.exportTime = 0;
      state.progress = 0;
      state.explode = 0;
      state.explodeTarget = 0;
      state.precision = 0.58;
      state.precisionTarget = 0.58;
      precisionRange.value = '58';
      state.orbitYaw = 0;
      state.orbitYawTarget = 0;
      state.orbitPitch = 0;
      state.orbitPitchTarget = 0;
      state.tensor = 0;
      state.tensorTarget = 0;
      state.tensorImpulse = 0;
      state.pulseRack = 14;
      state.pulseStart = -100;
      state.pointerActive = false;
      document.body.classList.add('is-exporting');
      $('#loading').classList.add('is-hidden');
      document.body.style.overflow = 'hidden';
      scrollTo(0, 0);
      resize();
      updateUI(0);
      renderScene();
      await new Promise(requestAnimationFrame);
      return { frames: Math.round(EXPORT_DURATION * fps) };
    },
    async frame(index) {
      const fps = state.exportFps;
      resize();
      state.exportTime = index / fps;
      state.progress = exportProgress(state.exportTime, fps);
      state.explode = state.explodeTarget;
      state.precision = state.precisionTarget;
      state.orbitYaw = state.orbitYawTarget;
      state.orbitPitch = state.orbitPitchTarget;
      state.tensor = state.tensorTarget;
      updateUI(state.progress);
      renderScene();
      await new Promise(requestAnimationFrame);
    },
    end() {
      state.exporting = false;
      state.exportTime = 0;
      document.body.classList.remove('is-exporting');
      document.body.style.overflow = '';
      state.visualTime = performance.now() / 1000;
      if (state.savedInteraction) {
        const saved = state.savedInteraction;
        state.explode = saved.explode;
        state.explodeTarget = saved.explodeTarget;
        state.precision = saved.precision;
        state.precisionTarget = saved.precisionTarget;
        precisionRange.value = String(Math.round(saved.precisionTarget * 100));
        state.orbitYaw = saved.orbitYaw;
        state.orbitYawTarget = saved.orbitYawTarget;
        state.orbitPitch = saved.orbitPitch;
        state.orbitPitchTarget = saved.orbitPitchTarget;
        state.tensor = saved.tensor;
        state.tensorTarget = saved.tensorTarget;
        state.tensorImpulse = saved.tensorImpulse;
        state.pulseRack = saved.pulseRack;
        state.pulseStart = state.visualTime - saved.pulseAge;
        state.savedInteraction = null;
      }
      scrollTo(0, state.savedScroll);
      updateScroll();
      updateUI(state.progress);
      renderScene();
    }
  };

  // ---------- Main loop ----------
  let lastTime = performance.now();
  function tick(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    if (!state.exporting) {
      state.visualTime = now / 1000;
      updateNavigationAnimation(now);
      updateScroll();
      const damping = 1 - Math.exp(-dt * 8.5);
      state.explode = lerp(state.explode, state.explodeTarget, damping);
      state.precision = lerp(state.precision, state.precisionTarget, damping);
      state.orbitYaw = lerp(state.orbitYaw, state.orbitYawTarget, damping);
      state.orbitPitch = lerp(state.orbitPitch, state.orbitPitchTarget, damping);
      state.tensor = lerp(state.tensor, state.tensorTarget, damping);
      state.tensorImpulse *= Math.exp(-dt * 1.7);
      updateUI(state.progress);
      renderScene();
    }
    requestAnimationFrame(tick);
  }

  resize();
  updateScroll();
  updateUI(state.progress);
  renderScene();
  state.ready = true;
  requestAnimationFrame(tick);
  requestAnimationFrame(() => $('#loading').classList.add('is-hidden'));
})();
