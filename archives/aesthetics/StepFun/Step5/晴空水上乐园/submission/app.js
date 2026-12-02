(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const GRID = 0.25;
  const MINI = 0.125;
  const canvas = document.getElementById('scene');
  const loading = document.getElementById('loading');

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xccefff, 310, 780);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.15, 1600);
  camera.position.set(210, 165, 245);

  const controls = new THREE.OrbitControls(camera, canvas);
  controls.target.set(0, 8, -5);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.enablePan = false;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.8;
  controls.minDistance = 24;
  controls.maxDistance = 540;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.update();

  const hemi = new THREE.HemisphereLight(0xeafaff, 0x88b982, 0.82);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(0xffffff, 0.16);
  scene.add(ambient);

  const sun = new THREE.DirectionalLight(0xfff3d2, 1.45);
  sun.position.set(135, 190, 105);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -195;
  sun.shadow.camera.right = 195;
  sun.shadow.camera.top = 175;
  sun.shadow.camera.bottom = -175;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 470;
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.055;
  sun.shadow.radius = 3;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0x9de8ff, 0.38);
  fill.position.set(-130, 90, -80);
  scene.add(fill);

  const sunDir = new THREE.Vector3(0.52, 0.76, 0.38).normalize();
  const clock = new THREE.Clock();
  const tmpObject = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  let seed = 927431;
  function rand() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function range(a, b) { return a + (b - a) * rand(); }
  function pick(arr) { return arr[Math.floor(rand() * arr.length)]; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function snap(v, step = GRID) { return Math.round(v / step) * step; }
  function hexToRgb(hex) {
    const c = new THREE.Color(hex);
    return { r: c.r, g: c.g, b: c.b };
  }
  function jitterColor(hex, amount = 0.035) {
    const c = new THREE.Color(hex);
    const j = (rand() - 0.5) * amount;
    c.offsetHSL((rand() - 0.5) * 0.008, j * 0.35, j);
    return c;
  }

  const palette = {
    white: 0xf9fdfd,
    warmWhite: 0xfff8e9,
    sky: 0x12a9e8,
    skyDeep: 0x007fc4,
    cyan: 0x35d6e5,
    lemon: 0xffd92e,
    mint: 0x54d9a5,
    pink: 0xff7ea8,
    lilac: 0xa68be8,
    coral: 0xff6f5c,
    orange: 0xff9530,
    green: 0x36c65f,
    leaf: 0x68cf3f,
    leafDark: 0x1b9c68,
    grass: 0x86d566,
    grassLight: 0xa6e57c,
    sand: 0xffe6b5,
    wood: 0xdca972,
    woodLight: 0xf0c991,
    rock: 0xa8b6b4,
    rockDark: 0x7e9898,
    navy: 0x234d68,
    glass: 0x9feaff,
    water: 0x24c8e7,
    foam: 0xeaffff
  };

  const cubeGeo = new THREE.BoxGeometry(1, 1, 1);

  class VoxelBatch {
    constructor(material, shadows = true) {
      this.material = material;
      this.shadows = shadows;
      this.items = [];
    }
    add(x, y, z, sx, sy, sz, color, ry = 0) {
      this.items.push({ x, y, z, sx, sy, sz, color, ry });
    }
    build() {
      if (!this.items.length) return null;
      const mesh = new THREE.InstancedMesh(cubeGeo, this.material, this.items.length);
      for (let i = 0; i < this.items.length; i++) {
        const v = this.items[i];
        tmpObject.position.set(v.x, v.y, v.z);
        tmpObject.rotation.set(0, v.ry, 0);
        tmpObject.scale.set(Math.max(MINI, v.sx), Math.max(MINI, v.sy), Math.max(MINI, v.sz));
        tmpObject.updateMatrix();
        mesh.setMatrixAt(i, tmpObject.matrix);
        mesh.setColorAt(i, typeof v.color === 'number' ? jitterColor(v.color) : v.color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = this.shadows;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.mesh = mesh;
      this.count = this.items.length;
      this.items.length = 0;
      return mesh;
    }
  }

  const materials = {
    solid: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.76, metalness: 0.02 }),
    glossy: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.27, metalness: 0.06 }),
    foliage: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 }),
    glass: new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.08, metalness: 0.02, transparent: true, opacity: 0.18,
      depthWrite: false, side: THREE.DoubleSide
    }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 }),
    dark: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.12 })
  };

  const batches = {
    solid: new VoxelBatch(materials.solid, true),
    glossy: new VoxelBatch(materials.glossy, true),
    foliage: new VoxelBatch(materials.foliage, true),
    glass: new VoxelBatch(materials.glass, false),
    glow: new VoxelBatch(materials.glow, false),
    dark: new VoxelBatch(materials.dark, true)
  };

  function box(x, y, z, sx, sy, sz, color, type = 'solid', ry = 0) {
    batches[type].add(
      snap(x, MINI), snap(y, MINI), snap(z, MINI),
      Math.max(MINI, snap(sx, MINI)), Math.max(MINI, snap(sy, MINI)), Math.max(MINI, snap(sz, MINI)),
      color, ry
    );
  }

  function voxelLine(a, b, color, thickness = 0.5, type = 'solid', step = 0.65) {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const n = Math.max(1, Math.ceil(va.distanceTo(vb) / step));
    for (let i = 0; i <= n; i++) {
      const p = va.clone().lerp(vb, i / n);
      box(p.x, p.y, p.z, thickness, thickness, thickness, color, type);
    }
  }

  function tiledRect(cx, cz, w, d, y, color, tile = 4, type = 'solid', variation = 0.025) {
    const nx = Math.max(1, Math.round(w / tile));
    const nz = Math.max(1, Math.round(d / tile));
    const sx = w / nx;
    const sz = d / nz;
    for (let ix = 0; ix < nx; ix++) {
      for (let iz = 0; iz < nz; iz++) {
        const c = typeof color === 'function' ? color(ix / nx, iz / nz, ix, iz) : color;
        box(cx - w / 2 + sx * (ix + 0.5), y, cz - d / 2 + sz * (iz + 0.5), sx - 0.06, 0.22, sz - 0.06, c, type);
      }
    }
  }

  function buildSky() {
    const skyGeo = new THREE.SphereGeometry(920, 40, 24);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x35b6f4) },
        uHorizon: { value: new THREE.Color(0xddf8ff) },
        uSun: { value: sunDir.clone() }
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        uniform vec3 uSun;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y * 1.35, 0.0, 1.0);
          vec3 col = mix(uHorizon, uTop, pow(h, 0.62));
          float s = max(dot(normalize(vDir), uSun), 0.0);
          col += vec3(1.0, 0.91, 0.68) * pow(s, 90.0) * 0.34;
          col += vec3(1.0, 0.98, 0.88) * pow(s, 520.0) * 0.75;
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.frustumCulled = false;
    scene.add(sky);

    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = glowCanvas.height = 128;
    const g = glowCanvas.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,240,1)');
    grad.addColorStop(0.18, 'rgba(255,248,206,.8)');
    grad.addColorStop(0.5, 'rgba(255,241,184,.18)');
    grad.addColorStop(1, 'rgba(255,241,184,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(glowCanvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sprite.position.copy(sunDir).multiplyScalar(700);
    sprite.scale.set(120, 120, 1);
    scene.add(sprite);
  }

  const waterMaterials = [];
  function makeWaterMaterial(options = {}) {
    const kind = options.kind || 0;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      extensions: { derivatives: true },
      uniforms: {
        uTime: { value: 0 },
        uKind: { value: kind },
        uShallow: { value: new THREE.Color(options.shallow || 0x62e4df) },
        uDeep: { value: new THREE.Color(options.deep || 0x159fd4) },
        uOpacity: { value: options.opacity == null ? 0.84 : options.opacity },
        uSun: { value: sunDir.clone() },
        uFogColor: { value: new THREE.Color(0xccefff) },
        uFogNear: { value: 310 },
        uFogFar: { value: 780 }
      },
      vertexShader: `
        uniform float uTime;
        uniform float uKind;
        varying vec3 vWorld;
        varying vec2 vUv;
        varying float vWave;
        varying float vDist;
        void main() {
          vec3 p = position;
          float wave = sin(p.x * 0.22 + uTime * 1.1) * 0.045;
          wave += sin(p.z * 0.31 - uTime * 0.82 + p.x * 0.08) * 0.04;
          if (uKind > 0.5 && uKind < 1.5) {
            float phase = mod(uTime, 60.0);
            float pre = exp(-pow((phase - 13.2) / 1.35, 2.0));
            wave += pre * (0.13 + 0.06 * sin(p.z * 0.48 - uTime * 1.35));
            for (int i = 0; i < 4; i++) {
              float start = 14.0 + float(i) * 2.0;
              float age = phase - start;
              if (age > 0.0 && age < 10.0) {
                float center = -15.0 + age * 7.2;
                float d = p.z - center;
                float amp = 0.62 + float(i) * 0.2;
                wave += exp(-d * d / 12.0) * cos(d * 0.72) * amp;
              }
            }
            wave += sin(p.z * 0.5 - uTime * 1.7) * 0.035;
          } else if (uKind > 1.5 && uKind < 2.5) {
            wave += sin(p.x * 0.34 + p.z * 0.24 - uTime * 2.0) * 0.055;
          } else if (uKind > 2.5) {
            wave += sin(p.x * 0.055 + p.z * 0.075 + uTime * 0.55) * 0.28;
            wave += sin(p.x * 0.11 - p.z * 0.09 - uTime * 0.72) * 0.12;
          }
          p.y += wave;
          vec4 world = modelMatrix * vec4(p, 1.0);
          vWorld = world.xyz;
          vUv = uv;
          vWave = wave;
          vec4 mv = viewMatrix * world;
          vDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uKind;
        uniform vec3 uShallow;
        uniform vec3 uDeep;
        uniform vec3 uSun;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;
        uniform float uOpacity;
        varying vec3 vWorld;
        varying vec2 vUv;
        varying float vWave;
        varying float vDist;
        void main() {
          vec3 dx = dFdx(vWorld);
          vec3 dy = dFdy(vWorld);
          vec3 n = normalize(cross(dx, dy));
          if (n.y < 0.0) n = -n;
          vec3 viewDir = normalize(cameraPosition - vWorld);
          float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
          float depthMix = clamp(vUv.y * 0.72 + 0.12, 0.0, 1.0);
          if (uKind > 2.5) depthMix = clamp((vUv.y + vUv.x) * 0.34, 0.0, 1.0);
          vec3 col = mix(uShallow, uDeep, depthMix);
          float c1 = sin(vWorld.x * 0.92 + uTime * 0.78 + sin(vWorld.z * 0.63));
          float c2 = sin(vWorld.z * 1.06 - uTime * 0.64 + sin(vWorld.x * 0.47));
          float caustic = pow(max(0.0, 1.0 - abs(c1 + c2) * 0.52), 9.0);
          col += caustic * 0.13;
          col = mix(col, vec3(0.67, 0.91, 1.0), fres * 0.48);
          float cloud = sin(vWorld.x * 0.017 + uTime * 0.008) * 0.55;
          cloud += sin(vWorld.z * 0.021 - uTime * 0.006) * 0.45;
          cloud = smoothstep(0.18, 0.82, cloud);
          col = mix(col, vec3(0.93, 0.98, 1.0), cloud * (0.05 + fres * 0.16));
          vec3 halfV = normalize(uSun + viewDir);
          float spec = pow(max(dot(n, halfV), 0.0), 110.0);
          float glitter = pow(max(0.0, sin(vWorld.x * 3.1 + uTime * 2.0) * sin(vWorld.z * 2.7 - uTime * 1.4)), 18.0);
          col += vec3(1.0) * spec * 0.72 + glitter * 0.08;
          float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
          float foam = (1.0 - smoothstep(0.0, 0.035, edge)) * 0.66;
          if (uKind > 0.5 && uKind < 1.5) foam += smoothstep(0.33, 0.68, vWave) * 0.72;
          if (uKind > 2.5) foam = 0.0;
          col = mix(col, vec3(0.94, 1.0, 1.0), clamp(foam, 0.0, 0.88));
          float fog = smoothstep(uFogNear, uFogFar, vDist);
          col = mix(col, uFogColor, fog);
          gl_FragColor = vec4(col, uOpacity);
        }
      `
    });
    waterMaterials.push(mat);
    return mat;
  }

  function fanGeometry(cx, cz, zBack, zFront, wBack, wFront, rows = 34, cols = 30) {
    const positions = [], uvs = [], indices = [];
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const z = lerp(zBack, zFront, v);
      const w = lerp(wBack, wFront, smooth(v));
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        positions.push(cx + (u * 2 - 1) * w, 0, z);
        uvs.push(u, v);
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c;
        const b = a + cols + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function rectWater(cx, cz, w, d, y, options = {}, segX = 24, segZ = 24) {
    const geo = new THREE.PlaneGeometry(w, d, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, makeWaterMaterial(options));
    mesh.position.set(cx, y, cz);
    mesh.renderOrder = 3;
    scene.add(mesh);
    return mesh;
  }

  function buildTerrain() {
    rectWater(0, -260, 1800, 1500, -1.65, {
      kind: 3, shallow: 0x74e6df, deep: 0x18a9d2, opacity: 0.97
    }, 90, 70);

    box(0, -1.15, 0, 340, 2.3, 230, palette.grass);
    // Mainland to the south and west; the open bay remains behind and to the right.
    box(0, -1.15, 226, 420, 2.3, 228, palette.grass);
    box(-249, -1.15, -4, 166, 2.3, 252, palette.grass);
    tiledRect(0, 222, 196, 210, 0.02, (u, v) => rand() > 0.72 ? palette.grassLight : palette.grass, 8, 'foliage');
    tiledRect(0, 0, 336, 226, 0.03, (u, v) => {
      const n = rand();
      return n > 0.7 ? palette.grassLight : n > 0.25 ? palette.grass : 0x91d673;
    }, 4);

    // Pale promenade and the two cross-park walkways.
    tiledRect(0, 108, 330, 10, 0.18, palette.warmWhite, 3);
    tiledRect(0, 61, 300, 6, 0.17, palette.warmWhite, 3);
    tiledRect(0, -30, 300, 7, 0.17, palette.warmWhite, 3);
    tiledRect(-151, 0, 7, 214, 0.17, palette.warmWhite, 3);
    tiledRect(151, 0, 7, 214, 0.17, palette.warmWhite, 3);

    // Entrance avenue.
    tiledRect(0, 181, 34, 146, 0.08, palette.warmWhite, 4);
    tiledRect(-13.2, 181, 3.4, 142, 0.24, palette.leaf, 3);
    tiledRect(13.2, 181, 3.4, 142, 0.24, palette.leaf, 3);
    for (let z = 120; z < 252; z += 12) {
      box(0, 0.34, z, 3.2, 0.28, 3.2, palette.pink, 'foliage');
      box(-1.1, 0.55, z, 0.5, 0.5, 0.5, palette.lemon, 'foliage');
      box(1.1, 0.55, z, 0.5, 0.5, 0.5, palette.white, 'foliage');
    }

    // Low white perimeter fence.
    for (let x = -166; x <= 166; x += 8) {
      box(x, 1.0, 112, 0.45, 2.0, 0.45, palette.white);
      if (x < 166) box(x + 4, 1.35, 112, 8, 0.22, 0.22, palette.white);
    }
    for (let z = -110; z <= 104; z += 8) {
      box(-166, 1.0, z, 0.45, 2.0, 0.45, palette.white);
      box(166, 1.0, z, 0.45, 2.0, 0.45, palette.white);
      if (z < 104) {
        box(-166, 1.35, z + 4, 0.22, 0.22, 8, palette.white);
        box(166, 1.35, z + 4, 0.22, 0.22, 8, palette.white);
      }
    }
    for (let x = -162; x <= 162; x += 8) {
      if (Math.abs(x) < 22) continue;
      box(x, 1.0, -112, 0.45, 2.0, 0.45, palette.white);
      if (x < 162) box(x + 4, 1.35, -112, 8, 0.22, 0.22, palette.white);
    }

    // Blocky shoreline revetment where the park meets the bay.
    for (let x = -166; x <= 166; x += 4) box(x, -0.55, -114, 4.05, 1.6, 2.4, palette.rock);
    for (let z = -110; z <= 110; z += 4) box(168, -0.55, z, 2.4, 1.6, 4.05, palette.rock);

    // Distant green ridge on the left.
    for (let i = 0; i < 26; i++) {
      const x = -330 + i * 10;
      const h = 16 + Math.sin(i * 0.58) * 8 + rand() * 9;
      const z = -205 + Math.sin(i * 0.35) * 24;
      for (let y = 0; y < h; y += 4) {
        const w = 18 - y * 0.32;
        box(x, y + 1, z, w, 4.2, 28 - y * 0.38, y > h * 0.55 ? 0x65b77b : 0x4c9f79, 'foliage');
      }
    }
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function labelTexture(title, subtitle, color = '#20a9e6', icon = '●') {
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = 240;
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    roundRectPath(g, 8, 8, 752, 224, 42);
    g.fillStyle = '#ffffff';
    g.fill();
    g.lineWidth = 10;
    g.strokeStyle = color;
    g.stroke();
    roundRectPath(g, 26, 26, 150, 188, 30);
    g.fillStyle = color;
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = '900 82px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(icon, 101, 124);
    g.textAlign = 'left';
    g.fillStyle = '#123c58';
    g.font = '800 55px "Microsoft YaHei", "PingFang SC", sans-serif';
    g.fillText(title, 208, 103, 520);
    g.fillStyle = '#63869a';
    g.font = '700 25px "Microsoft YaHei", sans-serif';
    g.fillText(subtitle, 210, 161, 520);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  function addSign(title, subtitle, x, y, z, w = 9, h = 2.8, color = palette.sky, icon = '●', ry = 0) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = ry;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, h + 0.35, 0.28), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
    frame.castShadow = true;
    group.add(frame);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: labelTexture(title, subtitle, '#' + new THREE.Color(color).getHexString(), icon), transparent: true })
    );
    face.position.z = 0.151;
    group.add(face);
    scene.add(group);
    return group;
  }

  function addMapBoard(x, y, z) {
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 520;
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    roundRectPath(g, 8, 8, 884, 504, 38);
    g.fillStyle = '#ffffff';
    g.fill();
    g.lineWidth = 10;
    g.strokeStyle = '#20a9e6';
    g.stroke();
    g.fillStyle = '#123c58';
    g.font = '800 38px "Microsoft YaHei", sans-serif';
    g.fillText('晴空水上乐园 · 全园导览', 42, 62);
    g.fillStyle = '#63869a';
    g.font = '700 19px "Microsoft YaHei", sans-serif';
    g.fillText('CLEARSKY BAY PARK MAP', 44, 92);

    const mx = 54, my = 118, mw = 792, mh = 338;
    g.save();
    roundRectPath(g, mx, my, mw, mh, 24);
    g.clip();
    g.fillStyle = '#9ddd7c';
    g.fillRect(mx, my, mw, mh);
    g.fillStyle = '#65d9e5';
    g.fillRect(mx + mw * 0.77, my, mw * 0.23, mh);
    g.fillRect(mx, my, mw, mh * 0.12);
    const X = wx => mx + (wx + 170) / 340 * mw;
    const Z = wz => my + (wz + 115) / 230 * mh;

    // Paths and lazy-river loop.
    g.strokeStyle = '#fff8e9';
    g.lineWidth = 13;
    g.beginPath();
    g.moveTo(X(0), Z(112)); g.lineTo(X(0), Z(-112));
    g.moveTo(X(-151), Z(0)); g.lineTo(X(151), Z(0));
    g.stroke();
    g.strokeStyle = '#39c9df';
    g.lineWidth = 15;
    g.beginPath();
    g.roundRect(X(-72), Z(-48), X(72) - X(-72), Z(68) - Z(-48), 28);
    g.stroke();

    // Wave pool and beach.
    g.fillStyle = '#ffe6b5';
    g.fillRect(X(-52), Z(49), X(52) - X(-52), Z(63) - Z(49));
    g.fillStyle = '#22b8e6';
    g.beginPath();
    g.moveTo(X(-8), Z(-18)); g.lineTo(X(8), Z(-18)); g.lineTo(X(46), Z(50)); g.lineTo(X(-46), Z(50)); g.closePath(); g.fill();

    // Mountain and slide zones.
    g.fillStyle = '#b0beb0';
    g.beginPath();
    g.roundRect(X(-92), Z(-108), X(92) - X(-92), Z(-30) - Z(-108), 24);
    g.fill();
    const zones = [
      [-150, -105, -92, -30, '#ff9fbd', '05'], [-45, -105, 45, -30, '#ffe16a', '01'],
      [92, -105, 150, -30, '#77dfb4', '06'], [-150, -10, -72, 28, '#77dfb4', '09'],
      [72, -10, 150, 28, '#59dfea', '11'], [-145, 55, -70, 105, '#ff9fbd', '08'],
      [-45, 72, 45, 110, '#ffe16a', '02'], [55, 55, 160, 110, '#ff8068', '12']
    ];
    for (const z of zones) {
      g.fillStyle = z[4];
      g.globalAlpha = 0.78;
      g.fillRect(X(z[0]), Z(z[1]), X(z[2]) - X(z[0]), Z(z[3]) - Z(z[1]));
      g.globalAlpha = 1;
      g.fillStyle = '#123c58';
      g.font = '900 20px "Microsoft YaHei", sans-serif';
      g.fillText(z[5], X(z[0]) + 8, Z(z[1]) + 27);
    }
    // Tower markers.
    for (const [wx, wz, col] of [[0, -82, '#12a9e8'], [-100, -79, '#ff6f5c'], [100, -79, '#36c65f']]) {
      g.fillStyle = col;
      g.beginPath(); g.arc(X(wx), Z(wz), 9, 0, TAU); g.fill();
      g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.stroke();
    }
    // Entrance arrow.
    g.fillStyle = '#123c58';
    g.beginPath();
    g.moveTo(X(0), Z(126)); g.lineTo(X(-9), Z(115)); g.lineTo(X(9), Z(115)); g.closePath(); g.fill();
    g.restore();

    g.fillStyle = '#123c58';
    g.font = '800 20px "Microsoft YaHei", sans-serif';
    g.fillText('入口', X(0) + 12, Z(126));
    g.fillStyle = '#63869a';
    g.font = '700 17px "Microsoft YaHei", sans-serif';
    g.fillText('海湾 BAY', mx + mw - 118, my + 30);
    g.fillText('北 N ↑', mx + 12, my + 30);

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const group = new THREE.Group();
    group.position.set(x, y, z);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(10.4, 5.9, 0.32), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
    frame.castShadow = true;
    group.add(frame);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(10, 5.5), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    face.position.z = 0.17;
    group.add(face);
    scene.add(group);
    box(x - 3.6, y - 2.1, z, 0.35, 2.4, 0.35, palette.white);
    box(x + 3.6, y - 2.1, z, 0.35, 2.4, 0.35, palette.white);
  }

  function umbrella(x, z, color, y = 0.25, radius = 2.7) {
    box(x, y + 1.55, z, 0.22, 3.1, 0.22, palette.woodLight);
    const step = 0.72;
    for (let ix = -Math.ceil(radius / step); ix <= Math.ceil(radius / step); ix++) {
      for (let iz = -Math.ceil(radius / step); iz <= Math.ceil(radius / step); iz++) {
        const dx = ix * step, dz = iz * step;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d <= radius) {
          const yy = y + 3.0 + (1 - d / radius) * 0.72;
          const col = (ix + iz) % 2 === 0 ? color : palette.warmWhite;
          box(x + dx, yy, z + dz, step + 0.03, 0.24, step + 0.03, col, 'glossy');
        }
      }
    }
    box(x, y + 3.75, z, 0.35, 0.35, 0.35, palette.white, 'glossy');
  }

  function lounger(x, z, color = palette.white, y = 0.28, ry = 0) {
    box(x, y + 0.32, z, 1.25, 0.22, 2.5, palette.woodLight, 'solid', ry);
    box(x, y + 0.5, z - 0.18, 1.08, 0.18, 1.75, color, 'glossy', ry);
    box(x, y + 0.78, z - 0.92, 1.08, 0.18, 0.62, color, 'glossy', ry);
    for (const dx of [-0.48, 0.48]) for (const dz of [-0.95, 0.95]) {
      box(x + dx, y + 0.12, z + dz, 0.16, 0.35, 0.16, palette.wood);
    }
  }

  function cabana(x, z, roofColor) {
    tiledRect(x, z, 6.5, 6.5, 0.26, palette.woodLight, 1.5);
    for (const dx of [-2.7, 2.7]) for (const dz of [-2.7, 2.7]) box(x + dx, 2.2, z + dz, 0.28, 4.0, 0.28, palette.white);
    for (let i = -3; i <= 3; i++) {
      const y = 4.25 + (3 - Math.abs(i)) * 0.22;
      box(x + i * 0.85, y, z, 0.9, 0.25, 6.6, i % 2 ? roofColor : palette.warmWhite, 'glossy');
    }
    curtainData.push({ x: x - 2.55, y: 2.0, z: z + 1.9, phase: x * 0.3 + z });
    curtainData.push({ x: x + 2.55, y: 2.0, z: z + 1.9, phase: x * 0.3 + z + 1.4 });
    lounger(x - 1.1, z - 0.6, palette.mint);
    lounger(x + 1.1, z - 0.6, palette.pink);
    box(x, 0.85, z + 1.25, 1.2, 0.18, 1.2, palette.woodLight);
    box(x, 0.55, z + 1.25, 0.25, 0.65, 0.25, palette.wood);
  }

  function lifeguardTower(x, z, ry = 0) {
    for (const dx of [-1.25, 1.25]) for (const dz of [-1.25, 1.25]) box(x + dx, 1.75, z + dz, 0.28, 3.5, 0.28, palette.white);
    box(x, 3.25, z, 3.4, 0.35, 3.4, palette.woodLight);
    box(x, 4.15, z - 0.25, 2.5, 1.55, 2.2, palette.white);
    box(x, 4.25, z + 0.88, 1.8, 0.75, 0.12, palette.sky, 'glossy');
    for (let i = -2; i <= 2; i++) box(x + i * 0.8, 5.2, z, 0.86, 0.24, 3.3, i % 2 ? palette.coral : palette.white, 'glossy');
    voxelLine([x, 3.4, z + 1.5], [x, 0.4, z + 4.0], palette.white, 0.22);
    for (let i = 0; i < 7; i++) box(x, 0.5 + i * 0.43, z + 1.65 + i * 0.34, 1.4, 0.18, 0.34, palette.woodLight);
  }

  function rectPool(cx, cz, w, d, options = {}) {
    const y = options.y || 0;
    const depth = options.depth || 1.4;
    const tile = options.tile || 2.5;
    const bottomColor = options.bottom || 0x55cfdf;
    const nx = Math.round(w / tile), nz = Math.round(d / tile);
    for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
      box(cx - w / 2 + (ix + 0.5) * w / nx, y - depth, cz - d / 2 + (iz + 0.5) * d / nz,
        w / nx - 0.05, 0.25, d / nz - 0.05, bottomColor, 'glossy');
    }
    for (let x = -w / 2; x <= w / 2; x += 1.2) {
      box(cx + x, y - 0.25, cz - d / 2, 1.25, 1.35, 0.8, palette.white);
      box(cx + x, y - 0.25, cz + d / 2, 1.25, 1.35, 0.8, palette.white);
    }
    for (let z = -d / 2; z <= d / 2; z += 1.2) {
      box(cx - w / 2, y - 0.25, cz + z, 0.8, 1.35, 1.25, palette.white);
      box(cx + w / 2, y - 0.25, cz + z, 0.8, 1.35, 1.25, palette.white);
    }
    const mesh = rectWater(cx, cz, w - 0.5, d - 0.5, y + 0.28, {
      kind: options.kind || 0,
      shallow: options.shallow || 0x67e5df,
      deep: options.deep || 0x1aa9d6,
      opacity: options.opacity || 0.84
    });
    return mesh;
  }

  function roundPool(cx, cz, radius, y = 0, color = 0x63ddd8) {
    const step = 1.0;
    for (let x = -radius; x <= radius; x += step) {
      for (let z = -radius; z <= radius; z += step) {
        const d = Math.sqrt(x * x + z * z);
        if (d < radius - 0.7) box(cx + x, y - 1.0, cz + z, 0.96, 0.25, 0.96, color, 'glossy');
        else if (d < radius + 0.25) box(cx + x, y + 0.05, cz + z, 1.0, 1.1, 1.0, palette.rock);
      }
    }
    const geo = new THREE.CircleGeometry(radius - 0.55, 48);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, makeWaterMaterial({ shallow: 0x8cebe2, deep: 0x35bfd4, opacity: 0.86 }));
    mesh.position.set(cx, y + 0.3, cz);
    mesh.renderOrder = 3;
    scene.add(mesh);
    return mesh;
  }

  let wavePoolMesh;
  let waveMachineScreen;
  let waveScreenCanvas;
  let waveScreenTexture;
  let waveScreenContext;
  let lastScreenSecond = -1;

  function buildWavePool() {
    const zBack = -18, zFront = 50, wBack = 8, wFront = 46;
    const rows = 25, cols = 28;
    for (let r = 0; r < rows; r++) {
      const v = r / rows;
      const z = lerp(zBack, zFront, v);
      const w = lerp(wBack, wFront, smooth(v));
      const count = Math.max(2, Math.floor(w));
      for (let c = -count; c <= count; c++) {
        const x = c * 1.8;
        if (Math.abs(x) > w - 0.8) continue;
        const t = clamp(v + Math.abs(x) / (w * 2.2), 0, 1);
        const col = new THREE.Color(0x8be9e1).lerp(new THREE.Color(0x279fd2), t);
        box(x, -1.35, z, 1.76, 0.25, 1.76, col, 'glossy');
      }
      box(-w, -0.18, z, 0.9, 1.5, 1.9, palette.white);
      box(w, -0.18, z, 0.9, 1.5, 1.9, palette.white);
    }
    for (let x = -wBack; x <= wBack; x += 1.5) box(x, -0.18, zBack, 1.55, 1.5, 0.9, palette.white);

    const geo = fanGeometry(0, 0, zBack + 0.4, zFront - 0.4, wBack - 0.4, wFront - 0.4, 40, 38);
    wavePoolMesh = new THREE.Mesh(geo, makeWaterMaterial({ kind: 1, shallow: 0x79ebe2, deep: 0x168fd0, opacity: 0.85 }));
    wavePoolMesh.position.y = 0.28;
    wavePoolMesh.renderOrder = 4;
    scene.add(wavePoolMesh);

    // Broad, pale sand beach in front of the fan.
    for (let x = -53; x <= 53; x += 2) {
      for (let z = 50; z <= 63; z += 2) {
        if (Math.abs(x) < 7 && z > 58) continue;
        box(x, 0.18, z, 1.96, 0.28, 1.96, rand() > 0.55 ? palette.sand : 0xffe9bd, 'glossy');
      }
    }
    const umbrellaColors = [palette.sky, palette.lemon, palette.pink, palette.mint];
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 9; i++) {
        const x = -42 + i * 10.5;
        if (Math.abs(x) < 8) continue;
        const z = 54 + row * 6.2;
        umbrella(x, z, umbrellaColors[(i + row) % umbrellaColors.length], 0.28, 2.45);
        lounger(x - 2.1, z + 0.3, palette.white);
        lounger(x + 2.1, z + 0.3, palette.white);
      }
    }
    lifeguardTower(-49, 49);
    lifeguardTower(49, 49);

    // Private cabanas along both sides.
    for (let i = 0; i < 3; i++) {
      cabana(-57, 13 + i * 10, [palette.sky, palette.pink, palette.lemon][i]);
      cabana(57, 13 + i * 10, [palette.lemon, palette.mint, palette.sky][i]);
    }

    // Wave-machine building at the deep end.
    box(0, 3.9, -22, 58, 7.8, 8, palette.white);
    box(0, 7.9, -22, 60, 0.5, 9, palette.sky, 'glossy');
    box(0, 2.0, -17.88, 52, 3.4, 0.18, palette.skyDeep, 'glossy');
    for (let i = -5; i <= 5; i++) box(i * 4.6, 7.1, -17.7, 0.18, 1.8, 0.18, palette.white);
    addSign('晴空水上乐园', 'CLEARSKY BAY · WAVE PARK', 0, 5.4, -17.68, 19, 4.1, palette.lemon, '≈');

    waveScreenCanvas = document.createElement('canvas');
    waveScreenCanvas.width = 512;
    waveScreenCanvas.height = 256;
    waveScreenContext = waveScreenCanvas.getContext('2d');
    waveScreenTexture = new THREE.CanvasTexture(waveScreenCanvas);
    waveScreenTexture.encoding = THREE.sRGBEncoding;
    waveMachineScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(9.2, 4.6),
      new THREE.MeshBasicMaterial({ map: waveScreenTexture })
    );
    waveMachineScreen.position.set(20, 5.0, -17.55);
    scene.add(waveMachineScreen);

    const flagColors = [palette.sky, palette.lemon, palette.pink, palette.mint, palette.white];
    for (let i = 0; i < 18; i++) {
      const x = -27 + i * 3.2;
      box(x, 8.9, -22, 0.12, 2.0, 0.12, palette.white);
      flagData.push({ x, y: 9.45, z: -22, color: flagColors[i % flagColors.length], phase: i * 0.7, scale: 1 });
    }
    voxelLine([-28, 9.6, -22], [28, 9.6, -22], palette.white, 0.1, 'solid', 1.0);
  }

  let riverCurve;
  const riverWidth = 6.5;

  function ribbonGeometry(curve, width, segments = 220) {
    const positions = [], uvs = [], indices = [];
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const p = curve.getPointAt(u);
      const t = curve.getTangentAt(u);
      const lat = new THREE.Vector3(-t.z, 0, t.x).normalize();
      for (let side = 0; side < 2; side++) {
        const s = side === 0 ? -1 : 1;
        positions.push(p.x + lat.x * width * 0.5 * s, 0, p.z + lat.z * width * 0.5 * s);
        uvs.push(u, side);
      }
    }
    for (let i = 0; i < segments; i++) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function buildRiver() {
    const pts = [
      [-58, 0, -48], [0, 0, -48], [58, 0, -48], [72, 0, -34], [72, 0, 54],
      [58, 0, 68], [0, 0, 68], [-58, 0, 68], [-72, 0, 54], [-72, 0, -34]
    ].map(p => new THREE.Vector3(...p));
    riverCurve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.22);
    const geo = ribbonGeometry(riverCurve, riverWidth, 260);
    const mesh = new THREE.Mesh(geo, makeWaterMaterial({ kind: 2, shallow: 0x74e8df, deep: 0x1eb4d5, opacity: 0.88 }));
    mesh.position.y = 0.24;
    mesh.renderOrder = 3;
    scene.add(mesh);

    for (let i = 0; i < 180; i++) {
      const u = i / 180;
      const p = riverCurve.getPointAt(u);
      const t = riverCurve.getTangentAt(u);
      const lat = new THREE.Vector3(-t.z, 0, t.x).normalize();
      for (const s of [-1, 1]) {
        box(p.x + lat.x * 4.0 * s, 0.08, p.z + lat.z * 4.0 * s, 1.05, 0.95, 1.05, palette.white);
        box(p.x + lat.x * 5.6 * s, 0.12, p.z + lat.z * 5.6 * s, 2.2, 0.22, 2.2, palette.warmWhite);
      }
    }

    // Wide main bridge from the plaza to the beach.
    tiledRect(0, 68, 11, 17, 1.2, palette.warmWhite, 1.5);
    for (const x of [-5.2, 5.2]) {
      for (let z = 61; z <= 75; z += 1.5) box(x, 2.0, z, 0.28, 1.5, 0.28, palette.white);
      box(x, 2.65, 68, 0.28, 0.22, 15, palette.sky, 'glossy');
    }
    for (let i = 0; i < 4; i++) {
      box(-5.8 + i * 3.85, 5.0, 68, 0.45, 0.45, 16, palette.white);
      box(-5.8 + i * 3.85, 5.25, 68, 3.9, 0.22, 16, i % 2 ? palette.sky : palette.white, 'glossy');
    }
    for (let i = 0; i < 4; i++) box(0, 0.35 + i * 0.22, 76 + i * 0.7, 11, 0.25, 0.8, palette.warmWhite);

    // Wooden footbridge on the west.
    for (let x = -81; x <= -63; x += 0.75) box(x, 1.05, 20, 0.7, 0.28, 5.2, Math.round(x * 4) % 2 ? palette.wood : palette.woodLight);
    for (const z of [17.6, 22.4]) {
      voxelLine([-81, 1.1, z], [-63, 1.1, z], palette.white, 0.18);
      for (let x = -80; x <= -64; x += 2) box(x, 1.65, z, 0.18, 1.2, 0.18, palette.white);
    }

    // Stepped arch bridge on the east.
    for (let i = 0; i <= 16; i++) {
      const x = 63 + i;
      const y = 1.0 + Math.sin(i / 16 * Math.PI) * 2.2;
      box(x, y, 20, 1.05, 0.35, 5.4, palette.warmWhite);
      box(x, y + 0.65, 17.5, 0.25, 1.3, 0.25, palette.white);
      box(x, y + 0.65, 22.5, 0.25, 1.3, 0.25, palette.white);
    }

    // Waterfall curtain on the west bank.
    for (let y = 1; y <= 9; y += 1.0) {
      for (let z = -8; z <= 0; z += 1.0) {
        if (y > 6 && (z < -6 || z > -2)) box(-76.5, y, z, 3.0, 1.05, 1.05, palette.rock);
      }
    }
    for (let y = 0.7; y < 8.8; y += 0.55) {
      for (let z = -6.5; z <= -1.5; z += 0.55) box(-74.6, y, z, 0.35, 0.6, 0.6, palette.glass, 'glass');
    }
    roundPool(-70, -4, 5.5, 0, 0x69dcd8);

    // Intermittent spray arch over the front river.
    for (const z of [64.6, 71.4]) box(-40, 2.7, z, 0.55, 5.4, 0.55, palette.sky, 'glossy');
    for (let z = 64.6; z <= 71.4; z += 0.55) {
      const y = 5.3 + Math.sin((z - 64.6) / 6.8 * Math.PI) * 1.6;
      box(-40, y, z, 0.6, 0.55, 0.6, palette.lemon, 'glossy');
    }

    // Crystal tunnel through the mountain at the back of the river.
    for (const x of [23, 39]) {
      for (let z = -54; z <= -42; z += 1.0) {
        const dz = Math.abs(z + 48);
        const h = 2.0 + Math.max(0, 5.5 - dz) * 1.2;
        box(x, h * 0.5, z, 2.0, h, 1.05, dz > 4 ? palette.rock : palette.rockDark);
      }
    }
    for (let x = 23; x <= 39; x += 1.0) {
      for (let z = -54; z <= -42; z += 1.0) {
        const dz = Math.abs(z + 48);
        if (dz < 5.4) box(x, 8.2 + (5.4 - dz) * 0.28, z, 1.05, 1.4, 1.05, palette.rock);
      }
    }
    for (let i = 0; i < 14; i++) {
      const x = 25 + rand() * 12;
      const z = pick([-53, -52, -44, -43]);
      const col = pick([palette.cyan, palette.lilac, palette.mint]);
      box(x, 2.4 + rand() * 2.8, z, 0.55, 0.8 + rand(), 0.55, col, 'glow');
    }
    voxelLine([23, 6.4, -53.2], [39, 6.4, -53.2], palette.lilac, 0.18, 'glow');
    voxelLine([23, 6.4, -42.8], [39, 6.4, -42.8], palette.cyan, 0.18, 'glow');
    // Mountain road bridging above the crystal tunnel.
    tiledRect(31, -48, 6.5, 25, 11.1, palette.warmWhite, 1.5);
    for (const x of [28.2, 33.8]) {
      voxelLine([x, 11.2, -60], [x, 11.2, -36], palette.white, 0.18);
      for (let z = -59; z <= -37; z += 2) box(x, 11.8, z, 0.18, 1.3, 0.18, palette.white);
    }
    for (let i = 0; i < 6; i++) box(31, 10.7 - i * 0.35, -35 + i * 0.7, 6.5, 0.3, 0.8, palette.warmWhite);

    // Four bank-side water cannons.
    for (const [x, z, dir] of [[-77, 28, 1], [77, -28, -1], [-57, 16, 1], [59, -18, -1]]) {
      box(x, 0.45, z, 1.8, 0.7, 1.8, palette.white);
      box(x, 1.15, z, 1.1, 1.1, 1.1, palette.lemon, 'glossy');
      box(x + dir * 0.75, 1.65, z, 1.8, 0.55, 0.55, palette.sky, 'glossy');
      box(x + dir * 1.55, 1.65, z, 0.35, 0.75, 0.75, palette.white, 'glossy');
    }

    // Two docks with ring racks.
    for (const [x, z] of [[-72, 36], [72, -20]]) {
      tiledRect(x + (x < 0 ? -4 : 4), z, 7, 8, 0.75, palette.woodLight, 1);
      for (let i = 0; i < 4; i++) box(x + (x < 0 ? -7.2 : 7.2), 1.3 + i * 0.55, z - 2.4, 0.22, 0.18, 4.8, palette.white);
      for (let i = 0; i < 4; i++) {
        const rx = x + (x < 0 ? -7.0 : 7.0);
        const rz = z - 1.8 + i * 1.2;
        for (let k = 0; k < 10; k++) {
          const a = k / 10 * TAU;
          box(rx + Math.cos(a) * 0.7, 1.75, rz + Math.sin(a) * 0.7, 0.34, 0.25, 0.34, k % 2 ? palette.pink : palette.white, 'glossy');
        }
      }
    }
  }

  function serviceBuilding(x, z, title, subtitle, roofColor) {
    box(x, 3.9, z, 19, 7.6, 12, palette.white);
    box(x, 7.9, z, 20, 0.55, 13, roofColor, 'glossy');
    for (let i = -2; i <= 2; i++) {
      box(x + i * 3.3, 4.8, z + 6.08, 2.5, 2.4, 0.16, palette.sky, 'glass');
      box(x + i * 3.3, 2.0, z + 6.1, 2.5, 1.1, 0.16, palette.glass, 'glass');
    }
    for (let i = -3; i <= 3; i++) box(x + i * 2.6, 6.2, z + 6.7, 2.5, 0.22, 1.6, i % 2 ? palette.white : roofColor, 'glossy');
    addSign(title, subtitle, x, 7.0, z + 6.35, 12, 2.2, roofColor, '★');
    for (let i = 0; i < 3; i++) box(x - 6 + i * 6, 8.55, z, 3.5, 0.6, 3.0, palette.white, 'glossy');
  }

  function buildEntrance() {
    tiledRect(0, 88, 102, 30, 0.63, (u, v) => {
      const r = Math.sqrt(Math.pow((u - 0.5) * 1.4, 2) + Math.pow(v - 0.5, 2));
      return Math.abs(r - 0.31) < 0.025 ? palette.sky : palette.warmWhite;
    }, 2.5, 'glossy');
    for (let i = 0; i < 5; i++) box(0, 0.18 + i * 0.13, 72.5 - i * 0.7, 102 - i * 3, 0.2, 0.8, palette.warmWhite);

    // Gate pillars and broad sky-blue canopy.
    for (const x of [-16, 16]) {
      box(x, 4.6, 102, 3.0, 9.2, 3.0, palette.white);
      box(x, 8.9, 102, 3.8, 0.7, 3.8, palette.sky, 'glossy');
      box(x, 1.0, 105, 3.6, 0.5, 4.5, palette.warmWhite);
    }
    box(0, 8.7, 102, 35, 2.2, 3.2, palette.white);
    box(0, 10.0, 102, 37, 0.65, 4.0, palette.sky, 'glossy');
    for (let i = -3; i <= 3; i++) box(i * 4.8, 10.5, 102, 4.9, 0.3, 4.2, i % 2 ? palette.white : palette.sky, 'glossy');
    addSign('晴空水上乐园', 'CLEARSKY BAY · SUMMER 2026', 0, 8.75, 103.68, 23, 3.2, palette.lemon, '≈');

    // Voxel ring logo above the gate.
    for (let i = 0; i < 40; i++) {
      const a = i / 40 * TAU;
      box(Math.cos(a) * 2.2, 12.3 + Math.sin(a) * 2.2, 102, 0.55, 0.55, 0.55, i % 5 === 0 ? palette.lemon : palette.sky, 'glossy');
    }

    for (const x of [-23, 23]) {
      box(x, 2.0, 101, 5.2, 3.8, 4.2, palette.white);
      box(x, 4.1, 101, 5.8, 0.45, 4.8, palette.lemon, 'glossy');
      box(x, 2.4, 103.15, 3.4, 1.2, 0.15, palette.sky, 'glass');
      for (let i = 0; i < 3; i++) box(x - 1.4 + i * 1.4, 1.1, 105, 0.28, 2.2, 0.28, palette.white);
    }

    serviceBuilding(-43, 93, '更衣 · 储物', 'LOCKERS & CHANGING', palette.sky);
    serviceBuilding(43, 93, '游客中心', 'RINGS & INFORMATION', palette.mint);

    // Circular plaza fountain.
    roundPool(0, 83, 5.2, 0.72, 0x73dfe0);
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * TAU;
      box(Math.cos(a) * 3.1, 1.0, 83 + Math.sin(a) * 3.1, 0.55, 0.5, 0.55, palette.white);
    }
    box(0, 1.45, 83, 1.4, 1.6, 1.4, palette.sky, 'glossy');
    box(0, 2.35, 83, 2.2, 0.35, 2.2, palette.white, 'glossy');

    // Map board, benches, flower beds and palms.
    addMapBoard(-36, 3.9, 106);
    for (const x of [-31, 31]) {
      box(x, 0.95, 87, 6.5, 0.3, 1.2, palette.woodLight);
      box(x, 1.45, 86.55, 6.5, 0.8, 0.22, palette.wood);
      for (const dx of [-2.5, 2.5]) box(x + dx, 0.55, 87, 0.25, 0.9, 0.8, palette.rockDark);
    }
    for (const x of [-54, 54]) {
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * TAU;
        box(x + Math.cos(a) * 3.2, 0.85, 81 + Math.sin(a) * 3.2, 1.2, 0.7, 1.2, palette.leaf, 'foliage');
        if (i % 2 === 0) box(x + Math.cos(a) * 3.2, 1.35, 81 + Math.sin(a) * 3.2, 0.4, 0.4, 0.4, i % 4 ? palette.pink : palette.lemon, 'foliage');
      }
    }
  }

  const flagData = [];
  const curtainData = [];
  const palmCrowns = [];
  const rides = [];
  const specialRides = {};
  const waterfallEmitters = [];
  const fountainEmitters = [];
  const surfEmitters = [];
  const hotSpringEmitters = [];
  const raceLights = [];
  const launchLights = [];

  function mountainHeight(x, z) {
    if (z > -25 || z < -116) return 0;
    const d = Math.max(Math.abs(x) / 100, Math.abs(z + 77) / 48);
    if (d < 0.48) return 16;
    if (d < 0.73) return 10;
    if (d < 1.02) return 4;
    return 0;
  }

  function buildMountain() {
    const layers = [
      { y: 2.0, h: 4.0, w: 184, d: 94, z: -77, top: 0x82d36d, side: 0x91aaa2 },
      { y: 6.0, h: 4.0, w: 146, d: 72, z: -78, top: 0x91dd75, side: 0x9fb2a7 },
      { y: 10.5, h: 5.0, w: 108, d: 54, z: -79, top: 0xa4e781, side: 0xb0beb0 }
    ];
    for (const layer of layers) {
      box(0, layer.y, layer.z, layer.w, layer.h, layer.d, layer.side);
      tiledRect(0, layer.z, layer.w - 1, layer.d - 1, layer.y + layer.h / 2 + 0.08, layer.top, 3.5, 'foliage', 0.04);
      for (let x = -layer.w / 2; x <= layer.w / 2; x += 3.5) {
        box(x, layer.y + 0.2, layer.z + layer.d / 2, 3.4, 2.0 + rand() * 1.8, 2.2, pick([palette.rock, palette.rockDark, 0xb9c3b7]));
        if (rand() > 0.45) box(x, layer.y + layer.h / 2 + 0.6, layer.z + layer.d / 2 - 1.2, 1.8, 1.1, 1.8, palette.leaf, 'foliage');
      }
    }
    // Blocky rocks and planting across the slopes.
    for (let i = 0; i < 90; i++) {
      const x = range(-88, 88);
      const z = range(-108, -34);
      const y = mountainHeight(x, z);
      if (y <= 0) continue;
      const s = range(1.0, 2.8);
      box(x, y + s * 0.35, z, s, s * 0.8, s, pick([palette.rock, palette.rockDark, 0xbcc6b8]));
      if (rand() > 0.35) {
        box(x + 1.2, y + 0.55, z + 0.8, 1.4, 1.0, 1.4, pick([palette.leaf, palette.leafDark, palette.green]), 'foliage');
        if (rand() > 0.6) box(x + 1.2, y + 1.2, z + 0.8, 0.35, 0.35, 0.35, pick([palette.pink, palette.lemon, palette.lilac]), 'foliage');
      }
    }

    // Two mountain waterfalls, built as translucent voxel curtains.
    for (const [x, z, top] of [[-39, -44, 13.2], [43, -51, 13.2]]) {
      for (let y = 1; y < top; y += 0.55) {
        for (let ix = -2; ix <= 2; ix++) box(x + ix * 0.62, y, z + Math.sin(y * 1.3) * 0.18, 0.58, 0.62, 0.45, palette.glass, 'glass');
      }
      roundPool(x, z + 2.4, 4.6, 0, 0x66dcd9);
      waterfallEmitters.push({ x, y: top, z, kind: 'fall', count: 46, spread: 2.6, life: 1.5, size: 0.34, power: 1.0 });
    }
  }

  function buildTower(cx, cz, base, height, main = false) {
    const col = main ? palette.sky : palette.white;
    const half = main ? 5.6 : 4.6;
    for (const dx of [-half, half]) for (const dz of [-half, half]) {
      for (let y = base; y < base + height; y += 1.0) {
        box(cx + dx, y + 0.5, cz + dz, 0.85, 1.02, 0.85, Math.round(y) % 4 === 0 ? palette.sky : col);
      }
      box(cx + dx, base + 0.2, cz + dz, 1.6, 0.5, 1.6, palette.white);
    }
    const levels = main ? [0.2, 0.4, 0.64, 0.86] : [0.18, 0.52, 0.84];
    for (const lv of levels) {
      const y = base + height * lv;
      box(cx, y, cz, half * 2 + 3.0, 0.55, half * 2 + 3.0, palette.white);
      for (let i = -half; i <= half; i += 1.0) {
        box(cx + i, y + 0.8, cz + half + 1.2, 0.18, 1.3, 0.18, palette.white);
        box(cx + i, y + 0.8, cz - half - 1.2, 0.18, 1.3, 0.18, palette.white);
      }
      box(cx, y + 1.35, cz + half + 1.2, half * 2 + 1, 0.18, 0.18, palette.sky, 'glossy');
      box(cx, y + 1.35, cz - half - 1.2, half * 2 + 1, 0.18, 0.18, palette.sky, 'glossy');
    }
    // Diagonal braces on all four faces.
    for (let l = 0; l < levels.length - 1; l++) {
      const y0 = base + height * levels[l] + 0.6;
      const y1 = base + height * levels[l + 1] - 0.2;
      for (const zside of [-1, 1]) {
        voxelLine([cx - half, y0, cz + zside * half], [cx + half, y1, cz + zside * half], palette.sky, 0.28, 'glossy');
        voxelLine([cx + half, y0, cz + zside * half], [cx - half, y1, cz + zside * half], palette.sky, 0.28, 'glossy');
      }
      for (const xside of [-1, 1]) {
        voxelLine([cx + xside * half, y0, cz - half], [cx + xside * half, y1, cz + half], palette.sky, 0.28, 'glossy');
      }
    }
    // Spiral stair visible inside the open frame.
    const stairs = Math.round(height * 2.1);
    for (let i = 0; i <= stairs; i++) {
      const a = i * 0.29;
      const r = main ? 3.2 : 2.5;
      const y = base + i / stairs * (height - 1);
      box(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r, 1.35, 0.22, 1.35, palette.woodLight);
      if (i % 4 === 0) box(cx + Math.cos(a) * (r + 0.65), y + 0.6, cz + Math.sin(a) * (r + 0.65), 0.15, 1.2, 0.15, palette.white);
    }
    // Roof canopies at the launch levels.
    for (const lv of levels.slice(1)) {
      const y = base + height * lv + 3.1;
      for (let i = -2; i <= 2; i++) box(cx + i * 1.8, y + (2 - Math.abs(i)) * 0.18, cz + half + 2.2, 1.9, 0.24, 4.2, i % 2 ? palette.lemon : palette.white, 'glossy');
    }
    if (main) {
      const topY = base + height - 0.5;
      for (let i = 0; i < 52; i++) {
        const a = i / 52 * TAU;
        box(cx + Math.cos(a) * 5.4, topY + Math.sin(a) * 5.4, cz, 0.72, 0.72, 0.72,
          i % 6 === 0 ? palette.lemon : i % 2 ? palette.white : palette.sky, 'glossy');
      }
      box(cx, topY, cz, 1.2, 1.2, 1.2, palette.white, 'glossy');
      addSign('晴空塔', 'SKY TOWER · 45 M', cx, base + height * 0.64 + 2.1, cz + half + 2.5, 8.5, 2.4, palette.lemon, '01');
    }
    return { cx, cz, base, height, top: base + height };
  }

  function buildSlidePath(name, rawPoints, color, options = {}) {
    const points = rawPoints.map(p => new THREE.Vector3(...p));
    const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', options.tension == null ? 0.28 : options.tension);
    const length = curve.getLength();
    const count = Math.max(12, Math.ceil(length / (options.step || 0.72)));
    const type = options.type || 'open';
    const width = options.width || 2.4;
    const radius = options.radius || 1.18;
    for (let i = 0; i <= count; i++) {
      const u = i / count;
      const p = curve.getPointAt(u);
      const tangent = curve.getTangentAt(u).normalize();
      const lateral = new THREE.Vector3(-tangent.z, 0, tangent.x);
      if (lateral.lengthSq() < 0.01) lateral.set(1, 0, 0);
      lateral.normalize();
      if (type === 'open' || type === 'wide') {
        const across = Math.max(2, Math.floor(width / 0.72));
        for (let j = -across; j <= across; j++) {
          const q = p.clone().addScaledVector(lateral, j * 0.72);
          box(q.x, q.y - 0.2, q.z, 0.78, 0.34, 0.78, color, 'glossy');
        }
        for (const s of [-1, 1]) {
          const q = p.clone().addScaledVector(lateral, s * (across * 0.72 + 0.25));
          box(q.x, q.y + 0.38, q.z, 0.36, 0.78, 0.36, s > 0 ? palette.white : color, 'glossy');
        }
        box(p.x, p.y - 0.42, p.z, Math.max(0.7, width * 0.62), 0.18, 0.7, palette.water, 'glossy');
      } else {
        const ringMat = type === 'glass' ? 'glass' : type === 'dark' ? 'dark' : 'glossy';
        const ringColor = type === 'glass' ? palette.glass : color;
        const segs = type === 'dark' ? 10 : 8;
        for (let k = 0; k < segs; k++) {
          const a = k / segs * TAU;
          const q = p.clone().addScaledVector(lateral, Math.cos(a) * radius);
          q.y += Math.sin(a) * radius;
          const s = type === 'glass' ? 0.58 : 0.76;
          box(q.x, q.y, q.z, s, s, s, ringColor, ringMat);
        }
        box(p.x, p.y - radius * 0.34, p.z, 0.95, 0.26, 0.95, palette.water, 'glossy');
        if (i % 6 === 0) {
          for (let k = 0; k < 4; k++) {
            const a = k / 4 * TAU + Math.PI / 4;
            const q = p.clone().addScaledVector(lateral, Math.cos(a) * (radius + 0.05));
            q.y += Math.sin(a) * (radius + 0.05);
            box(q.x, q.y, q.z, 0.3, 0.3, 0.3, type === 'dark' ? palette.lilac : palette.white, type === 'dark' ? 'glow' : 'glossy');
          }
        }
      }
      if (i % 11 === 0 && p.y > 2.5) {
        const ground = Math.max(0, mountainHeight(p.x, p.z));
        if (p.y - ground > 2.0) {
          const h = p.y - ground;
          box(p.x, ground + h / 2, p.z, 0.48, h, 0.48, i % 22 === 0 ? palette.sky : palette.white);
          box(p.x, ground + 0.15, p.z, 1.2, 0.35, 1.2, palette.rock);
        }
      }
    }
    const profile = [];
    let profileTime = 0;
    const profileSteps = 180;
    for (let i = 0; i <= profileSteps; i++) {
      const u = i / profileSteps;
      if (i > 0) {
        const tangent = curve.getTangentAt(u).normalize();
        const downhill = Math.max(0, -tangent.y);
        const uphill = Math.max(0, tangent.y);
        const speedFactor = 0.68 + downhill * 1.85 + uphill * 0.22;
        profileTime += (1 / profileSteps) / speedFactor;
      }
      profile.push({ t: profileTime, u });
    }
    const profileDuration = profileTime || 1;
    for (const p of profile) p.t /= profileDuration;
    const ride = {
      name, curve, length, color,
      kind: options.rider || 'ring',
      speed: options.speed || 0.028,
      offset: options.offset == null ? rand() : options.offset,
      count: options.count || clamp(Math.floor(length / 28), 2, 5),
      special: options.special || null,
      index: options.index || 0,
      width,
      profile
    };
    rides.push(ride);
    if (options.special) specialRides[options.special] = ride;
    return ride;
  }

  function buildFunnelBowl(cx, cz, baseY, color, kind = 'funnel') {
    const levels = kind === 'funnel' ? 12 : 10;
    const maxR = kind === 'funnel' ? 11.5 : 10.0;
    for (let l = 0; l < levels; l++) {
      const r = lerp(maxR, 1.8, l / (levels - 1));
      const y = baseY + l * 0.72;
      const n = Math.max(12, Math.round(TAU * r / 0.78));
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU;
        box(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r, 0.82, 0.42, 0.82, i % 5 === 0 ? palette.white : color, 'glossy');
      }
    }
    box(cx, baseY - 0.4, cz, 4.0, 0.5, 4.0, palette.navy, 'dark');
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU;
      box(cx + Math.cos(a) * maxR, baseY + 1.0, cz + Math.sin(a) * maxR, 0.55, 3.0, 0.55, palette.white);
    }
  }

  function buildHalfpipe(cx, cz, baseY, color) {
    const width = 9.0;
    for (let i = 0; i <= 24; i++) {
      const a = i / 24 * Math.PI;
      const z = cz + Math.cos(a) * 8.5;
      const y = baseY + Math.sin(a) * 8.5;
      for (let x = -width / 2; x <= width / 2; x += 0.75) {
        box(cx + x, y, z, 0.8, 0.38, 0.8, Math.round(x * 4) % 2 ? color : palette.white, 'glossy');
      }
      box(cx - width / 2 - 0.25, y + 0.55, z, 0.35, 1.1, 0.8, palette.white);
      box(cx + width / 2 + 0.25, y + 0.55, z, 0.35, 1.1, 0.8, palette.white);
    }
  }

  function buildSlides() {
    const central = buildTower(0, -82, 16, 45, true);
    buildTower(-100, -79, 7, 28, false);
    buildTower(100, -79, 6, 25, false);

    // 01 — near-vertical speed slide.
    buildSlidePath('垂直高速', [
      [5, 54, -78], [5, 51, -72], [5, 42, -66], [5, 25, -54], [5, 8, -34], [5, 1.5, -10]
    ], palette.coral, { width: 2.6, rider: 'ring', speed: 0.052, count: 3, special: 'launch' });
    addSign('01 垂直高速', 'SKY DROP · LAUNCH POD', 10, 51, -70, 7.2, 2.0, palette.coral, '↓');

    // 02 — transparent vertical loop.
    const loopPts = [[-5, 54, -79], [-10, 50, -71], [-14, 43, -64], [-14, 36, -61]];
    for (let i = 1; i <= 18; i++) {
      const a = -Math.PI / 2 + i / 18 * TAU;
      loopPts.push([-14 + Math.cos(a) * 7, 43 + Math.sin(a) * 7, -61]);
    }
    loopPts.push([-14, 33, -57], [-18, 20, -42], [-20, 2, -14]);
    buildSlidePath('回环滑道', loopPts, palette.sky, { type: 'glass', radius: 1.28, rider: 'ring', speed: 0.031, count: 4 });
    addSign('02 回环滑道', 'LOOP · CLEAR TUBE', -22, 48, -67, 7.2, 2.0, palette.sky, '◎');

    // 03 — intertwined double helix.
    for (let lane = 0; lane < 2; lane++) {
      const pts = [[8 + lane * 5, 43, -80]];
      for (let i = 0; i <= 42; i++) {
        const u = i / 42;
        const a = lane * Math.PI + u * TAU * 2.35;
        const r = 12.5 - u * 2.0;
        pts.push([Math.cos(a) * r, lerp(42, 4, u), -58 + Math.sin(a) * r]);
      }
      pts.push([lane ? 7 : -7, 1.5, -15]);
      buildSlidePath('双螺旋 ' + (lane + 1), pts, lane ? palette.lemon : palette.sky, {
        type: 'glass', radius: 1.12, rider: 'ring', speed: 0.026 + lane * 0.002, count: 5, offset: lane * 0.37
      });
    }
    addSign('03 双螺旋', 'DOUBLE HELIX', 18, 40, -74, 7.4, 2.0, palette.lemon, '∞');

    // 04 — six-lane rainbow racing slide.
    const rainbow = [palette.coral, palette.orange, palette.lemon, palette.mint, palette.sky, palette.lilac];
    for (let lane = 0; lane < 6; lane++) {
      const x = -7.5 + lane * 3.0;
      buildSlidePath('彩虹竞速 ' + (lane + 1), [
        [x, 43, -76], [x, 37, -64], [x, 30.5, -54], [x, 33.5, -43],
        [x, 24, -32], [x, 14, -22], [x, 1.8, -11]
      ], rainbow[lane], { width: 2.0, rider: 'mat', speed: 0.04, count: 1, special: 'rainbow', index: lane, offset: 0 });
    }
    addSign('04 彩虹竞速', '6 LANES · RACE', 0, 39, -69, 9.5, 2.2, palette.lemon, '6');
    box(0, 5.0, -4.5, 22, 0.45, 0.45, palette.white);
    for (let i = 0; i < 6; i++) {
      const light = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.25, 0.45), new THREE.MeshBasicMaterial({ color: 0x315a6b }));
      light.position.set(-7.5 + i * 3.0, 5.9, -4.5);
      scene.add(light);
      raceLights.push(light);
    }

    // Extreme slides on the west tower.
    buildSlidePath('巨型漏斗', [[-100, 34, -78], [-110, 30, -66], [-118, 24, -54], [-118, 16, -40], [-118, 11, -32]],
      palette.pink, { type: 'wide', width: 3.2, rider: 'ring', speed: 0.03, count: 3, special: 'funnel' });
    buildFunnelBowl(-118, -31, 3.0, palette.pink, 'funnel');

    buildSlidePath('巨碗', [[-92, 34, -78], [-84, 29, -65], [-77, 21, -51], [-76, 12, -37], [-76, 7, -28]],
      palette.mint, { type: 'wide', width: 3.0, rider: 'ring', speed: 0.033, count: 3, special: 'bowl' });
    buildFunnelBowl(-76, -27, 2.5, palette.mint, 'bowl');

    buildSlidePath('U 型滑板', [[-104, 34, -76], [-119, 29, -61], [-130, 21, -46], [-132, 13, -31]],
      palette.lemon, { type: 'wide', width: 3.4, rider: 'mat', speed: 0.035, count: 2, special: 'upipe' });
    buildHalfpipe(-132, -17, 1.0, palette.lemon);

    buildSlidePath('黑洞管道', [[-98, 34, -82], [-116, 30, -91], [-101, 23, -99], [-72, 14, -89], [-55, 5, -68]],
      palette.navy, { type: 'dark', radius: 1.35, rider: 'ring', speed: 0.027, count: 4 });
    addSign('极限滑道区', 'FUNNEL · BOWL · U · BLACK HOLE', -104, 31, -66, 12, 2.6, palette.pink, '05');

    // Family slides on the east tower.
    buildSlidePath('家庭筏滑道', [[104, 29, -77], [117, 24, -64], [126, 19, -49], [120, 14, -36], [109, 7, -23], [103, 1.8, -10]],
      palette.orange, { type: 'wide', width: 4.2, rider: 'raft', speed: 0.024, count: 3 });
    for (let lane = 0; lane < 2; lane++) {
      buildSlidePath('亲子双人管道 ' + (lane + 1), [
        [95 + lane * 7, 28, -80], [85 + lane * 8, 23, -67], [91 + lane * 5, 17, -53],
        [103 - lane * 7, 10, -39], [104 - lane * 9, 2, -23]
      ], lane ? palette.lilac : palette.cyan, { type: 'tube', radius: 1.05, rider: 'ring', speed: 0.03, count: 3, offset: lane * 0.4 });
    }
    for (let lane = 0; lane < 3; lane++) {
      const x = 110 + lane * 7;
      buildSlidePath('短波浪 ' + (lane + 1), [
        [x, 20, -68], [x + 2, 16, -57], [x - 1, 12, -47], [x + 2, 9, -37], [x, 2, -23]
      ], [palette.mint, palette.pink, palette.sky][lane], { width: 2.8, rider: 'mat', speed: 0.035, count: 2, offset: lane * 0.3 });
    }
    addSign('家庭滑道区', 'FAMILY RAFT · KIDS TUBES', 103, 26, -68, 11.5, 2.5, palette.mint, '06');

    // Long water coaster with two uphill booster sections.
    buildSlidePath('水上过山车', [
      [100, 29, -80], [132, 27, -73], [145, 21, -57], [139, 15, -41], [124, 11, -28],
      [111, 8, -14], [95, 8, -1], [88, 5, 10], [88, 1.8, 18]
    ], palette.sky, { type: 'wide', width: 3.4, rider: 'raft', speed: 0.022, count: 4, special: 'coaster' });
    addSign('07 水上过山车', 'HYDRO COASTER', 137, 23, -55, 8.2, 2.2, palette.sky, '↗');

    // Splash and run-out pools.
    rectPool(0, -10, 46, 17, { shallow: 0x79e8df, deep: 0x1aadd7 });
    rectPool(-76, -17, 20, 15, { shallow: 0x7ce9dd, deep: 0x1aa6d2 });
    rectPool(-118, -17, 22, 17, { shallow: 0x7ce9dd, deep: 0x1aa6d2 });
    rectPool(-132, -2, 19, 15, { shallow: 0x7ce9dd, deep: 0x1aa6d2 });
    rectPool(-53, -61, 16, 12, { shallow: 0x7ce9dd, deep: 0x1aa6d2 });
    rectPool(104, -7, 23, 16, { shallow: 0x7ce9dd, deep: 0x1aa6d2 });
    rectPool(88, 19, 22, 17, { shallow: 0x7ce9dd, deep: 0x1aa6d2 });

    // Ring conveyor lifts beside each tower.
    for (const [x, z, h] of [[-91, -73, 28], [91, -73, 25], [9, -88, 43]]) {
      box(x, h / 2 + 1, z, 1.4, h, 1.4, palette.navy, 'dark');
      for (let y = 1; y < h; y += 1.2) box(x + 0.78, y, z, 0.25, 0.35, 1.2, palette.white, 'glossy');
    }

    // Transparent launch pod and animated trapdoor.
    const pod = new THREE.Group();
    pod.position.set(5, 53.2, -76.5);
    const podGlass = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.0, 3.2), materials.glass.clone());
    podGlass.material.opacity = 0.2;
    pod.add(podGlass);
    for (const dx of [-1.65, 1.65]) for (const dz of [-1.65, 1.65]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.2, 0.22), new THREE.MeshStandardMaterial({ color: palette.white, roughness: 0.35 }));
      post.position.set(dx, 0, dz);
      pod.add(post);
    }
    for (let i = 0; i < 3; i++) {
      const light = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.25), new THREE.MeshBasicMaterial({ color: 0x315a6b }));
      light.position.set(-0.8 + i * 0.8, 1.45, 1.72);
      pod.add(light);
      launchLights.push(light);
    }
    const doorPivot = new THREE.Group();
    doorPivot.position.set(0, -2.0, 1.6);
    const door = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.22, 3.0), new THREE.MeshStandardMaterial({ color: palette.coral, roughness: 0.32 }));
    door.position.z = -1.5;
    doorPivot.add(door);
    pod.add(doorPivot);
    scene.add(pod);
    specialRides.launchDoor = doorPivot;
  }

  let bucketPivot;
  let bucketWater;
  const waterWheels = [];
  const boats = [];
  const clouds = [];
  const cloudShadows = [];

  function meshBox(group, x, y, z, sx, sy, sz, color, roughness = 0.65) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshStandardMaterial({ color, roughness }));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  function buildKidsZone() {
    rectPool(-104, 78, 42, 31, { shallow: 0x8cece3, deep: 0x38c4d9, opacity: 0.88 });
    // Castle foundation and four colorful towers.
    box(-104, 1.0, 79, 24, 1.4, 18, palette.warmWhite);
    const towerSpecs = [
      [-114, 73, 8.5, palette.pink], [-94, 73, 10.5, palette.sky],
      [-114, 85, 7.0, palette.lemon], [-94, 85, 9.0, palette.mint]
    ];
    for (const [x, z, h, col] of towerSpecs) {
      box(x, 1.6 + h / 2, z, 4.6, h, 4.6, palette.white);
      for (let y = 2.5; y < h + 1; y += 2.0) box(x, y, z + 2.35, 3.2, 1.0, 0.18, col, 'glossy');
      for (let i = -2; i <= 2; i++) box(x + i * 1.0, h + 2.0 + (2 - Math.abs(i)) * 0.35, z, 1.05, 0.3, 5.2, i % 2 ? col : palette.white, 'glossy');
      box(x, h + 3.1, z, 0.25, 1.5, 0.25, palette.woodLight);
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * TAU;
        box(x + Math.cos(a) * 0.9, h + 3.9, z + Math.sin(a) * 0.9, 0.28, 0.28, 0.28, k % 2 ? palette.lemon : col, 'glossy');
      }
    }
    // Multiple platforms and net bridges.
    for (const [y, z, col] of [[4.2, 75, palette.pink], [6.3, 79, palette.sky], [8.2, 83, palette.lemon]]) {
      box(-104, y, z, 22, 0.4, 3.2, palette.white);
      for (let x = -114; x <= -94; x += 1.0) box(x, y + 0.75, z + 1.5, 0.16, 1.3, 0.16, col);
    }
    for (let x = -113; x <= -95; x += 1.0) {
      box(x, 5.3, 79, 0.16, 0.16, 8.0, palette.white);
    }
    for (let z = 75; z <= 83; z += 1.0) box(-104, 6.7, z, 20, 0.16, 0.16, palette.white);

    // Small voxel slides from the castle platforms.
    buildSlidePath('城堡小滑梯 A', [[-112, 7.2, 76], [-108, 5.4, 71], [-103, 2.0, 68], [-99, 0.9, 67]],
      palette.pink, { width: 1.5, rider: 'mat', speed: 0.06, count: 1, offset: 0.2 });
    buildSlidePath('城堡小滑梯 B', [[-96, 9.2, 82], [-91, 7.0, 78], [-87, 3.2, 75], [-86, 0.9, 74]],
      palette.sky, { width: 1.5, rider: 'mat', speed: 0.055, count: 1, offset: 0.65 });
    const spiralPts = [[-86, 6.8, 91]];
    for (let i = 0; i <= 30; i++) {
      const u = i / 30;
      const a = u * TAU * 1.45;
      spiralPts.push([-86 + Math.cos(a) * 3.1, lerp(6.5, 1.2, u), 91 + Math.sin(a) * 3.1]);
    }
    buildSlidePath('城堡螺旋滑梯', spiralPts, palette.lilac, { width: 1.25, rider: 'mat', speed: 0.052, count: 1, offset: 0.35 });
    box(-86, 3.6, 91, 0.55, 6.4, 0.55, palette.white);

    // Giant tipping bucket at the top.
    bucketPivot = new THREE.Group();
    bucketPivot.position.set(-104, 13.0, 79);
    const bucketColor = palette.lemon;
    meshBox(bucketPivot, 0, -1.6, 0, 4.4, 0.4, 4.4, bucketColor);
    meshBox(bucketPivot, -2.05, -0.3, 0, 0.35, 3.0, 4.4, bucketColor);
    meshBox(bucketPivot, 2.05, -0.3, 0, 0.35, 3.0, 4.4, bucketColor);
    meshBox(bucketPivot, 0, -0.3, -2.05, 4.4, 3.0, 0.35, bucketColor);
    meshBox(bucketPivot, 0, -0.3, 2.05, 4.4, 3.0, 0.35, palette.sky);
    bucketWater = meshBox(bucketPivot, 0, 0.7, 0, 3.7, 0.35, 3.7, palette.water, 0.15);
    bucketWater.material.transparent = true;
    bucketWater.material.opacity = 0.72;
    for (const x of [-2.3, 2.3]) meshBox(bucketPivot, x, 1.2, 0, 0.25, 2.6, 0.25, palette.white);
    scene.add(bucketPivot);

    // Water wheels and spray nozzles.
    for (const [x, y, z, col] of [[-116, 5.2, 80, palette.mint], [-92, 6.2, 80, palette.pink]]) {
      const wheel = new THREE.Group();
      wheel.position.set(x, y, z);
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU;
        const paddle = meshBox(wheel, Math.cos(a) * 1.4, Math.sin(a) * 1.4, 0, 0.55, 0.55, 0.7, i % 2 ? col : palette.white);
        paddle.rotation.z = a;
      }
      meshBox(wheel, 0, 0, 0, 0.5, 0.5, 1.0, palette.woodLight);
      scene.add(wheel);
      waterWheels.push({ group: wheel, speed: x < -100 ? 0.8 : -0.65 });
    }

    // Mushroom and flower sprinklers.
    for (const [x, z, col] of [[-121, 68, palette.pink], [-88, 68, palette.lemon], [-121, 91, palette.mint], [-87, 91, palette.sky]]) {
      box(x, 1.0, z, 0.45, 2.0, 0.45, palette.white);
      for (let ix = -2; ix <= 2; ix++) for (let iz = -2; iz <= 2; iz++) {
        if (ix * ix + iz * iz <= 5) box(x + ix * 0.65, 2.2 + (2 - Math.abs(ix) - Math.abs(iz)) * 0.18, z + iz * 0.65, 0.7, 0.28, 0.7, col, 'glossy');
      }
      fountainEmitters.push({ x, y: 2.5, z, kind: 'sprinkle', count: 20, spread: 2.8, life: 1.4, size: 0.22, power: 0.75, phase: rand() * 4 });
    }
    // Tiny animal fountains.
    for (const [x, z, col] of [[-111, 64, palette.lemon], [-97, 64, palette.mint]]) {
      box(x, 0.8, z, 3.0, 1.2, 2.2, col, 'glossy');
      box(x + 1.0, 1.7, z, 1.2, 1.2, 1.4, col, 'glossy');
      box(x + 1.25, 2.0, z + 0.75, 0.25, 0.25, 0.25, palette.navy, 'glossy');
      fountainEmitters.push({ x: x + 1.4, y: 1.9, z: z + 0.8, kind: 'jet', count: 18, spread: 1.0, life: 1.0, size: 0.2, power: 0.55, phase: rand() * 3 });
    }
    // Shade canopy and benches.
    for (let i = 0; i < 5; i++) {
      box(-123 + i * 3.0, 3.4, 96, 3.1, 0.25, 5.0, i % 2 ? palette.white : palette.sky, 'glossy');
      box(-123 + i * 3.0, 1.8, 98.2, 0.22, 3.4, 0.22, palette.white);
      box(-123 + i * 3.0, 0.9, 97, 2.2, 0.25, 0.8, palette.woodLight);
    }
    addSign('儿童戏水城堡', 'KIDS CASTLE · TIPPING BUCKET', -104, 11.5, 88.5, 13.5, 2.7, palette.pink, '08');
  }

  function lilyPad(x, z, radius, color) {
    const step = 0.65;
    for (let ix = -radius; ix <= radius; ix += step) {
      for (let iz = -radius; iz <= radius; iz += step) {
        const d = Math.sqrt(ix * ix + iz * iz);
        if (d < radius && !(ix > 0.2 && Math.abs(iz) < 0.35)) {
          box(x + ix, 0.55, z + iz, step + 0.02, 0.22, step + 0.02, color, 'foliage');
        }
      }
    }
  }

  function buildActivityAndSpa() {
    rectPool(-107, 5, 41, 31, { shallow: 0x79e8df, deep: 0x1ba8d3 });
    for (let i = 0; i < 8; i++) lilyPad(-123 + i * 4.6, 5 + Math.sin(i * 0.9) * 2.0, 1.65, i % 2 ? palette.leaf : palette.mint);
    // Overhead cargo net.
    for (let x = -124; x <= -90; x += 2.2) voxelLine([x, 6.4, -7], [x, 6.4, 17], palette.white, 0.12, 'solid', 1.0);
    for (let z = -7; z <= 17; z += 2.4) voxelLine([-124, 6.4, z], [-90, 6.4, z], palette.white, 0.12, 'solid', 1.0);
    for (const x of [-124, -90]) for (const z of [-7, 17]) box(x, 3.2, z, 0.35, 6.4, 0.35, palette.woodLight);
    // Climbing wall leaning over the water.
    for (let y = 0; y <= 8; y += 0.8) {
      for (let z = -5; z <= 15; z += 0.8) {
        if ((Math.round(y * 10) + Math.round(z * 10)) % 3 === 0) box(-126.5 + y * 0.12, y + 0.6, z, 0.8, 0.75, 0.75, pick([palette.coral, palette.lemon, palette.sky, palette.mint]), 'glossy');
      }
    }
    voxelLine([-126.5, 0.5, -5], [-125.5, 8.5, -5], palette.white, 0.25);
    voxelLine([-126.5, 0.5, 15], [-125.5, 8.5, 15], palette.white, 0.25);
    // Two water basketball hoops.
    for (const [x, z] of [[-116, 17], [-98, -7]]) {
      box(x, 2.3, z, 0.25, 4.4, 0.25, palette.white);
      box(x, 4.2, z + (z > 0 ? -0.5 : 0.5), 1.8, 1.2, 0.18, palette.white, 'glossy');
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU;
        box(x + Math.cos(a) * 0.65, 3.45, z + (z > 0 ? -0.7 : 0.7) + Math.sin(a) * 0.65, 0.16, 0.16, 0.16, palette.coral, 'glossy');
      }
    }
    addSign('活动池', 'FLOATING PADS · CLIMB · HOOPS', -107, 6.8, 22, 10.5, 2.3, palette.mint, '09');

    // Tiered hot-spring pools and a warm wooden deck.
    tiledRect(-150, -27, 28, 35, 0.35, palette.woodLight, 2);
    roundPool(-156, -20, 6.2, 0.65, 0x79e3d6);
    roundPool(-141, -27, 6.8, 0.4, 0x86e7d8);
    roundPool(-154, -38, 5.2, 0.2, 0x74dccf);
    voxelLine([-152, 1.0, -22], [-147, 0.86, -25], palette.glass, 0.38, 'glass', 0.3);
    voxelLine([-147, 0.86, -25], [-141, 0.72, -27], palette.glass, 0.38, 'glass', 0.3);
    voxelLine([-151, 0.52, -35], [-147, 0.62, -31], palette.glass, 0.34, 'glass', 0.3);
    voxelLine([-147, 0.62, -31], [-141, 0.72, -27], palette.glass, 0.34, 'glass', 0.3);
    for (const [x, z] of [[-156, -20], [-141, -27], [-154, -38]]) {
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * TAU;
        hotSpringEmitters.push({ x: x + Math.cos(a) * 2.6, y: 0.8, z: z + Math.sin(a) * 2.6, kind: 'bubble', count: 8, spread: 0.3, life: 1.3, size: 0.18, power: 0.4, phase: rand() * 2 });
      }
    }
    for (let i = 0; i < 8; i++) {
      const x = -161 + (i % 2) * 24;
      const z = -39 + Math.floor(i / 2) * 7.5;
      lounger(x, z, i % 2 ? palette.white : palette.mint, 0.45, i % 2 ? Math.PI / 2 : 0);
    }
    for (let i = 0; i < 12; i++) {
      const x = -162 + rand() * 25;
      const z = rand() > 0.5 ? -46 : -9;
      box(x, 1.2, z, 1.8, 1.8, 1.8, pick([palette.leaf, palette.leafDark, palette.green]), 'foliage');
    }
    addSign('温泉休闲池', 'HOT SPRING · PRIVATE DECKS', -150, 5.0, -10, 11, 2.4, palette.lilac, '10');

    // Surf simulator with a standing voxel wave.
    rectPool(108, 6, 29, 39, { shallow: 0x74e7e0, deep: 0x159fd1, opacity: 0.9 });
    for (let ix = -14; ix <= 14; ix++) {
      for (let iy = 0; iy <= 10; iy++) {
        const u = iy / 10;
        const x = 108 + ix * 0.76;
        const z = 18 - u * 4.8;
        const y = 0.55 + Math.sin(u * Math.PI) * 4.9;
        box(x, y, z, 0.72, 0.58, 0.68, iy > 7 ? palette.foam : palette.glass, iy > 7 ? 'glossy' : 'glass');
      }
    }
    for (let ix = -14; ix <= 14; ix++) {
      box(108 + ix * 0.76, 5.55 + Math.sin(ix * 0.8) * 0.12, 15.0, 0.82, 0.72, 1.25, palette.foam, 'glossy');
    }
    const surfPositions = [], surfIndices = [];
    const surfCols = 32, surfRows = 16;
    for (let r = 0; r <= surfRows; r++) {
      const u = r / surfRows;
      for (let c = 0; c <= surfCols; c++) {
        const x = 97 + c / surfCols * 22;
        surfPositions.push(x, 0.55 + Math.sin(u * Math.PI) * 6.2, 18 - u * 5.5);
      }
    }
    for (let r = 0; r < surfRows; r++) for (let c = 0; c < surfCols; c++) {
      const a = r * (surfCols + 1) + c, b = a + surfCols + 1;
      surfIndices.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const surfGeo = new THREE.BufferGeometry();
    surfGeo.setAttribute('position', new THREE.Float32BufferAttribute(surfPositions, 3));
    surfGeo.setIndex(surfIndices);
    surfGeo.computeVertexNormals();
    const surfSheet = new THREE.Mesh(surfGeo, new THREE.MeshStandardMaterial({
      color: 0x6fe7ed, emissive: 0x0a6175, emissiveIntensity: 0.18,
      transparent: true, opacity: 0.62, roughness: 0.12, metalness: 0.04, side: THREE.DoubleSide, depthWrite: false
    }));
    surfSheet.renderOrder = 5;
    scene.add(surfSheet);
    surfEmitters.push({ x: 108, y: 1.0, z: 18, kind: 'surf', count: 90, spread: 10.5, life: 1.5, size: 0.25, power: 1.1 });
    // Grandstand and surfboard rack.
    for (let row = 0; row < 4; row++) {
      box(128 + row * 1.3, 0.6 + row * 0.55, 6, 1.25, 0.5 + row * 0.55, 25, palette.white);
      for (let z = -4; z <= 16; z += 3.2) box(128 + row * 1.3, 1.2 + row * 0.55, z, 0.7, 0.25, 2.4, row % 2 ? palette.sky : palette.lemon, 'glossy');
    }
    for (let i = 0; i < 7; i++) {
      box(94, 1.3, -7 + i * 1.4, 0.25, 2.6, 0.25, palette.white);
      box(94.2, 2.2, -7 + i * 1.4, 0.35, 1.8, 0.8, i % 2 ? palette.lemon : palette.pink, 'glossy');
    }
    addSign('冲浪模拟器', 'FLOW RIDER · STANDING WAVE', 108, 6.5, 27, 11.5, 2.5, palette.sky, '11');
  }

  function giantProp(type, x, y, z, color) {
    if (type === 'icecream') {
      box(x, y + 1.2, z, 1.4, 2.4, 1.4, 0xe5ae62, 'glossy');
      box(x, y + 3.0, z, 3.2, 1.5, 3.2, palette.pink, 'glossy');
      box(x, y + 4.2, z, 2.5, 1.2, 2.5, palette.white, 'glossy');
      box(x, y + 5.2, z, 1.4, 0.8, 1.4, palette.lemon, 'glossy');
    } else if (type === 'drink') {
      box(x, y + 2.1, z, 3.0, 4.2, 3.0, palette.white, 'glossy');
      box(x, y + 1.5, z + 1.53, 3.05, 1.2, 0.18, color, 'glossy');
      box(x + 0.7, y + 5.0, z, 0.35, 3.2, 0.35, palette.coral, 'glossy');
      box(x + 0.7, y + 6.5, z, 1.8, 0.35, 0.35, palette.coral, 'glossy');
    } else if (type === 'burger') {
      box(x, y + 1.0, z, 4.0, 1.2, 3.6, 0xe7ad58, 'glossy');
      box(x, y + 1.9, z, 4.4, 0.55, 3.9, palette.leaf, 'foliage');
      box(x, y + 2.5, z, 4.0, 0.7, 3.6, 0x8c5438, 'glossy');
      box(x, y + 3.1, z, 4.2, 0.45, 3.8, palette.lemon, 'glossy');
      box(x, y + 3.9, z, 3.8, 1.1, 3.5, 0xf1bd68, 'glossy');
    } else {
      box(x, y + 2.1, z, 4.4, 3.4, 0.7, color, 'glossy');
      box(x - 1.3, y + 2.4, z + 0.42, 1.5, 1.1, 0.18, palette.glass, 'glass');
      box(x + 1.3, y + 2.4, z + 0.42, 1.5, 1.1, 0.18, palette.glass, 'glass');
    }
  }

  function buildFoodStreet() {
    const shops = [
      { x: 70, name: '冰淇淋', sub: 'ICE CREAM', col: palette.pink, prop: 'icecream', icon: '🍦' },
      { x: 86, name: '鲜果刨冰', sub: 'SHAVED ICE', col: palette.sky, prop: 'drink', icon: '❄' },
      { x: 102, name: '阳光果汁', sub: 'FRESH JUICE', col: palette.lemon, prop: 'drink', icon: '◒' },
      { x: 118, name: '海湾汉堡', sub: 'BAY BURGER', col: palette.mint, prop: 'burger', icon: '≋' },
      { x: 134, name: '炭火烧烤', sub: 'BBQ GRILL', col: palette.coral, prop: 'burger', icon: '♨' },
      { x: 150, name: '纪念品', sub: 'SOUVENIRS', col: palette.lilac, prop: 'glasses', icon: '★' }
    ];
    tiledRect(110, 94, 104, 10, 0.24, palette.warmWhite, 2.5);
    for (const shop of shops) {
      box(shop.x, 2.8, 83, 13.2, 5.4, 10.0, palette.white);
      box(shop.x, 5.7, 83, 14.0, 0.5, 10.8, shop.col, 'glossy');
      box(shop.x, 2.2, 88.1, 8.2, 2.7, 0.18, palette.sky, 'glass');
      for (let i = -3; i <= 3; i++) box(shop.x + i * 1.75, 4.35, 90.0, 1.8, 0.24, 2.6, i % 2 ? palette.white : shop.col, 'glossy');
      addSign(shop.name, shop.sub, shop.x, 5.0, 88.35, 9.4, 1.9, shop.col, shop.icon);
      giantProp(shop.prop, shop.x, 6.0, 83, shop.col);
    }
    // Ice-cream cart at the end of the street.
    box(157, 1.4, 95, 4.2, 2.2, 2.6, palette.white, 'glossy');
    box(157, 2.65, 95, 4.6, 0.35, 3.0, palette.pink, 'glossy');
    for (const x of [155.4, 158.6]) for (const z of [94.0, 96.0]) box(x, 0.55, z, 0.65, 0.65, 0.45, palette.navy, 'dark');
    giantProp('icecream', 157, 2.8, 95, palette.pink);

    // Terrace facing the wave pool.
    tiledRect(108, 55, 61, 12, 0.3, palette.woodLight, 2);
    for (let i = 0; i < 5; i++) {
      const x = 84 + i * 12;
      umbrella(x, 55, [palette.sky, palette.lemon, palette.pink, palette.mint, palette.lilac][i], 0.3, 2.6);
      for (const dx of [-2.0, 2.0]) {
        box(x + dx, 0.9, 55, 1.5, 0.18, 1.5, palette.white, 'glossy');
        box(x + dx, 0.55, 55, 0.25, 0.7, 0.25, palette.wood);
      }
    }
    addSign('餐饮街', 'SUNSET TERRACE · 6 SHOPS', 110, 8.2, 90, 14, 2.7, palette.coral, '12');
  }

  function palm(x, z, h = 8, leanX = 0, leanZ = 0) {
    const segs = Math.round(h / 0.72);
    for (let i = 0; i < segs; i++) {
      const u = i / segs;
      const xx = x + leanX * u * u;
      const zz = z + leanZ * u * u;
      box(xx, 0.45 + i * 0.72, zz, 0.68 - u * 0.16, 0.76, 0.68 - u * 0.16, i % 3 === 0 ? 0xb98355 : 0xd7a268);
    }
    const top = 0.45 + segs * 0.72;
    palmCrowns.push({ x: x + leanX, y: top, z: z + leanZ, phase: rand() * TAU, size: h / 8 });
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * TAU + rand();
      box(x + leanX + Math.cos(a) * 0.45, top - 0.25, z + leanZ + Math.sin(a) * 0.45, 0.45, 0.45, 0.45, 0x8b603d);
    }
  }

  function shrub(x, z, scale = 1, flowers = false) {
    const col = pick([palette.leaf, palette.leafDark, palette.green, 0x4fc47a]);
    box(x, 0.65 * scale, z, 1.8 * scale, 1.2 * scale, 1.8 * scale, col, 'foliage');
    box(x + 0.7 * scale, 0.55 * scale, z + 0.4 * scale, 1.1 * scale, 0.9 * scale, 1.2 * scale, col, 'foliage');
    if (flowers) {
      for (let i = 0; i < 4; i++) box(x + range(-1, 1) * scale, 1.35 * scale, z + range(-1, 1) * scale, 0.28, 0.28, 0.28, pick([palette.pink, palette.lemon, palette.white]), 'foliage');
    }
  }

  function buildPlants() {
    // Entrance avenue allée.
    for (let z = 118; z <= 250; z += 13) {
      palm(-23, z, range(8, 10), -0.8, 0);
      palm(23, z, range(8, 10), 0.8, 0);
    }
    // Promenade and cross paths.
    for (let x = -154; x <= 154; x += 18) {
      if (Math.abs(x) > 24 && Math.abs(x + 36) > 8) palm(x, 106, range(7, 9), x * 0.004, -0.5);
    }
    for (let z = -100; z <= 100; z += 20) {
      if (z < -48 || z > -6) palm(-158, z, range(7, 10), 0.7, 0);
      palm(158, z, range(7, 10), -0.7, 0);
    }
    // River banks, leaving bridges and features open.
    for (let i = 0; i < 34; i++) {
      const u = i / 34;
      const p = riverCurve.getPointAt(u);
      const t = riverCurve.getTangentAt(u);
      const lat = new THREE.Vector3(-t.z, 0, t.x).normalize();
      const s = i % 2 ? 1 : -1;
      const x = p.x + lat.x * 9.5 * s;
      const z = p.z + lat.z * 9.5 * s;
      if (Math.abs(x) < 12 || (Math.abs(z + 48) < 8)) continue;
      palm(x, z, range(6.5, 9.5), range(-0.8, 0.8), range(-0.8, 0.8));
    }
    // Slope planting.
    for (let i = 0; i < 55; i++) {
      const x = range(-82, 82);
      const z = range(-106, -35);
      const y = mountainHeight(x, z);
      if (y > 0) shrub(x, z, range(0.7, 1.3), rand() > 0.55);
    }
    // Flower beds and shade shrubs around the plaza and food street.
    for (let i = 0; i < 28; i++) {
      const x = range(-62, 62);
      const z = pick([76, 104, 112]);
      if (Math.abs(x) < 26) continue;
      shrub(x, z, range(0.65, 1.0), true);
    }
    for (let i = 0; i < 18; i++) shrub(range(62, 160), range(72, 108), range(0.7, 1.1), i % 3 === 0);
  }

  function createBoat(x, z, scale, cruise = false) {
    const group = new THREE.Group();
    if (!cruise) {
      meshBox(group, 0, 0, 0, 3.2 * scale, 1.0 * scale, 8 * scale, palette.white);
      meshBox(group, 0, -0.45 * scale, 0, 2.6 * scale, 0.5 * scale, 7.2 * scale, palette.skyDeep);
      meshBox(group, 0, 4.5 * scale, 0, 0.22 * scale, 9 * scale, 0.22 * scale, palette.white);
      for (let i = 0; i < 7; i++) {
        const w = (7 - i) * 0.55 * scale;
        meshBox(group, w * 0.5 + 0.2, 2.0 * scale + i * 0.85 * scale, 0, w, 0.82 * scale, 0.18 * scale, i % 2 ? palette.white : 0xfff3cf);
      }
      meshBox(group, -1.1 * scale, 1.8 * scale, -1.8 * scale, 0.8 * scale, 0.55 * scale, 0.18 * scale, palette.sky);
    } else {
      meshBox(group, 0, 0, 0, 13 * scale, 3.2 * scale, 42 * scale, palette.white);
      meshBox(group, 0, -1.5 * scale, 0, 11 * scale, 1.2 * scale, 38 * scale, palette.skyDeep);
      for (let i = 0; i < 4; i++) meshBox(group, 0, (2.5 + i * 1.5) * scale, -4 * scale, (10 - i) * scale, 1.2 * scale, (28 - i * 3) * scale, palette.white);
      meshBox(group, 0, 9 * scale, -8 * scale, 2 * scale, 4 * scale, 2 * scale, palette.coral);
      for (let i = -3; i <= 3; i++) meshBox(group, i * 1.4 * scale, 3.7 * scale, 21.1 * scale, 0.7 * scale, 0.7 * scale, 0.18 * scale, palette.sky, 0.2);
    }
    group.position.set(x, -0.9, z);
    group.rotation.y = cruise ? 0.15 : range(-0.5, 0.5);
    scene.add(group);
    boats.push({ group, baseX: x, baseZ: z, speed: cruise ? 0.18 : range(0.25, 0.55), phase: rand() * TAU });
  }

  function serviceKiosk(x, z, color) {
    box(x, 1.7, z, 4.2, 3.2, 3.6, palette.white);
    box(x, 3.45, z, 4.8, 0.4, 4.2, color, 'glossy');
    box(x, 2.0, z + 1.83, 2.6, 1.2, 0.16, palette.sky, 'glass');
    box(x, 2.0, z + 1.94, 0.35, 1.1, 0.12, palette.white);
    box(x, 2.0, z + 1.94, 1.1, 0.35, 0.12, palette.white);
  }

  function drinkingFountain(x, z) {
    box(x, 0.55, z, 0.65, 1.1, 0.65, palette.sky, 'glossy');
    box(x, 1.15, z, 1.0, 0.25, 0.9, palette.white, 'glossy');
    box(x + 0.25, 1.4, z, 0.18, 0.45, 0.18, palette.cyan, 'glossy');
  }

  function buildServices() {
    serviceKiosk(-88, 25, palette.mint);
    serviceKiosk(126, 29, palette.sky);
    serviceKiosk(-126, 61, palette.pink);
    serviceKiosk(50, 60, palette.lemon);
    serviceKiosk(-160, -8, palette.lilac);
    for (const [x, z] of [[-62, 73], [62, 73], [-82, 58], [82, 58], [-145, 17], [145, 17], [-18, 112], [18, 112]]) drinkingFountain(x, z);
  }

  function buildCloudShadows() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(128, 128, 12, 128, 128, 126);
    grad.addColorStop(0, 'rgba(38,91,120,0.72)');
    grad.addColorStop(0.48, 'rgba(38,91,120,0.38)');
    grad.addColorStop(1, 'rgba(38,91,120,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    const specs = [
      [-105, 38, 88, 62], [5, 12, 104, 70], [112, -18, 92, 64],
      [-38, -52, 82, 58], [82, 64, 96, 62], [-128, -82, 74, 54]
    ];
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.11, depthWrite: false, color: 0x69a9c4 });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(s[2], s[3]), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(s[0], 0.34, s[1]);
      mesh.renderOrder = 2;
      scene.add(mesh);
      cloudShadows.push({ mesh, x: s[0], z: s[1], phase: i * 1.37, speed: 0.018 + i * 0.0015 });
    }
  }

  function buildSeaAndCity() {
    createBoat(215, -155, 1.2, false);
    createBoat(-190, -185, 1.0, false);
    createBoat(275, -265, 1.4, false);
    createBoat(-75, -265, 1.0, true);

    for (let i = 0; i < 34; i++) {
      const x = 115 + i * 6.2 + range(-2, 2);
      const z = -255 - range(0, 55);
      const h = range(12, 54) * (0.65 + rand() * 0.6);
      const w = range(4.5, 9.0);
      const col = pick([0xf7fcfc, 0xe9f7fa, 0xd8f0f6, 0xc7e8f2, 0xffffff]);
      box(x, h / 2 - 1, z, w, h, w * 0.8, col);
      if (h > 30) box(x, h + 1, z, w * 0.55, 3, w * 0.5, col);
      for (let y = 5; y < h - 2; y += 4.5) {
        box(x, y, z + w * 0.41, w * 0.72, 0.55, 0.12, 0x9ed6e5, 'glossy');
      }
    }

    // Voxel cumulus clusters.
    for (let i = 0; i < 14; i++) {
      const center = new THREE.Vector3(range(-420, 420), range(105, 175), range(-390, 120));
      const blocks = [];
      const n = 18 + Math.floor(rand() * 16);
      for (let j = 0; j < n; j++) {
        const a = rand() * TAU;
        const r = Math.sqrt(rand()) * 27;
        blocks.push({
          x: Math.cos(a) * r,
          y: range(-3, 7) - r * 0.08,
          z: Math.sin(a) * r * 0.58,
          sx: range(7, 15),
          sy: range(4, 9),
          sz: range(6, 13),
          color: rand() > 0.78 ? 0xdceff7 : 0xffffff
        });
      }
      clouds.push({ center, blocks, speed: range(0.35, 0.8), phase: rand() * TAU });
    }
  }

  class DynamicBatch {
    constructor(material, capacity) {
      this.mesh = new THREE.InstancedMesh(cubeGeo, material, capacity);
      this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
      this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.mesh.frustumCulled = false;
      this.mesh.count = 0;
      this.capacity = capacity;
      this.count = 0;
      scene.add(this.mesh);
    }
    reset() { this.count = 0; }
    set(x, y, z, sx, sy, sz, color, ry = 0, rx = 0, rz = 0) {
      if (this.count >= this.capacity) return;
      tmpObject.position.set(x, y, z);
      tmpObject.rotation.set(rx, ry, rz);
      tmpObject.scale.set(Math.max(0.02, sx), Math.max(0.02, sy), Math.max(0.02, sz));
      tmpObject.updateMatrix();
      this.mesh.setMatrixAt(this.count, tmpObject.matrix);
      this.mesh.setColorAt(this.count, color instanceof THREE.Color ? color : tmpColor.set(color));
      this.count++;
    }
    commit() {
      this.mesh.count = this.count;
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  const riderBatch = new DynamicBatch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.03 }), 5200);
  const particleBatch = new DynamicBatch(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }), 4200);
  const foamBatch = new DynamicBatch(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88, depthWrite: false }), 2800);
  const foliageBatch = new DynamicBatch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }), 5200);
  const flagBatch = new DynamicBatch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48, side: THREE.DoubleSide }), 1000);
  const cloudBatch = new DynamicBatch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0 }), 1300);
  const streamBatch = new DynamicBatch(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, depthWrite: false }), 900);

  function hash(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  function addRing(batch, p, color, radius = 0.72, segments = 14, ryOffset = 0, tiltX = 0, tiltZ = 0) {
    for (let k = 0; k < segments; k++) {
      const a = k / segments * TAU;
      batch.set(
        p.x + Math.cos(a) * radius,
        p.y + Math.sin(a * 2 + ryOffset) * 0.025 + Math.sin(a) * radius * tiltX + Math.cos(a) * radius * tiltZ,
        p.z + Math.sin(a) * radius,
        0.34, 0.22, 0.52, k % 4 === 0 ? palette.white : color, -a
      );
    }
  }

  function addRaft(batch, p, color, radius = 1.25) {
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * TAU;
      batch.set(p.x + Math.cos(a) * radius, p.y, p.z + Math.sin(a) * radius, 0.52, 0.3, 0.52, k % 3 === 0 ? palette.white : color, -a);
    }
    batch.set(p.x, p.y - 0.03, p.z, 1.15, 0.22, 1.15, palette.warmWhite);
  }

  function addMat(batch, p, color) {
    batch.set(p.x, p.y, p.z, 1.35, 0.2, 0.86, color);
    batch.set(p.x, p.y + 0.13, p.z - 0.28, 0.55, 0.12, 0.25, palette.white);
  }

  function waveHeightAt(x, z, t) {
    let h = Math.sin(x * 0.22 + t * 1.1) * 0.045 + Math.sin(z * 0.31 - t * 0.82 + x * 0.08) * 0.04;
    const phase = t % 60;
    const pre = Math.exp(-Math.pow((phase - 13.2) / 1.35, 2));
    h += pre * (0.13 + 0.06 * Math.sin(z * 0.48 - t * 1.35));
    for (let i = 0; i < 4; i++) {
      const age = phase - (14 + i * 2);
      if (age > 0 && age < 10) {
        const center = -15 + age * 7.2;
        const d = z - center;
        h += Math.exp(-d * d / 12) * Math.cos(d * 0.72) * (0.62 + i * 0.2);
      }
    }
    return h;
  }

  function eventLocal(t, start, period) {
    const p = ((t - start) % period + period) % period;
    return p;
  }

  function profileU(ride, phase) {
    if (!ride.profile || !ride.profile.length) return phase;
    const target = clamp(phase, 0, 1);
    let lo = 0, hi = ride.profile.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ride.profile[mid].t < target) lo = mid + 1;
      else hi = mid;
    }
    const b = ride.profile[lo];
    const a = ride.profile[Math.max(0, lo - 1)];
    const span = b.t - a.t;
    const f = span > 0 ? (target - a.t) / span : 0;
    return lerp(a.u, b.u, clamp(f, 0, 1));
  }

  function updateRiders(t) {
    riderBatch.reset();
    if (exportState && t >= 23 && t < 28) {
      const ride = rides.find(r => r.name === '双螺旋 1');
      const u = lerp(0.08, 0.72, (t - 23) / 5);
      const p = ride.curve.getPointAt(u);
      p.y += 0.45;
      addRing(riderBatch, p, palette.lemon, 0.72, 14, t);
    }
    if (exportState && t >= 28 && t < 32) {
      const ride = rides.find(r => r.name === '回环滑道');
      const u = lerp(0.08, 0.72, (t - 28) / 4);
      const p = ride.curve.getPointAt(u);
      p.y += 0.45;
      addRing(riderBatch, p, palette.sky, 0.72, 14, t);
    }
    for (const ride of rides) {
      if (ride.special === 'funnel') {
        for (let j = 0; j < 2; j++) {
          const a = t * 1.75 + j * Math.PI;
          const r = 7.8 + Math.sin(t * 0.82 + j) * 2.0;
          const p = new THREE.Vector3(-118 + Math.cos(a) * r, 4.0 + (11.5 - r) * 0.68, -31 + Math.sin(a) * r);
          addRing(riderBatch, p, j ? palette.lemon : palette.pink, 0.85, 14, t);
        }
        continue;
      }
      if (ride.special === 'bowl') {
        for (let j = 0; j < 2; j++) {
          const cycle = (t * 0.14 + j * 0.5) % 1;
          const a = t * (1.8 + cycle * 2.4) + j * Math.PI;
          const r = lerp(8.6, 1.2, cycle);
          const p = new THREE.Vector3(-76 + Math.cos(a) * r, 3.0 + (10 - r) * 0.72, -27 + Math.sin(a) * r);
          addRing(riderBatch, p, j ? palette.sky : palette.mint, 0.82, 14, t);
        }
        continue;
      }
      if (ride.special === 'upipe') {
        for (let j = 0; j < 2; j++) {
          const u = (Math.sin(t * 0.72 + j * Math.PI) + 1) * 0.5;
          const p = new THREE.Vector3(-132 + (j ? 1.8 : -1.8), 1.25 + Math.sin(u * Math.PI) * 8.5, -17 + Math.cos(u * Math.PI) * 8.5);
          addMat(riderBatch, p, j ? palette.white : palette.lemon);
        }
        continue;
      }

      for (let j = 0; j < ride.count; j++) {
        let u;
        if (ride.special === 'launch') {
          const local = eventLocal(t, 41, 20);
          u = local < 0.7 ? 0 : local > 4.4 ? 0 : Math.pow(clamp((local - 0.7) / 3.7, 0, 1), 1.65);
        } else if (ride.special === 'rainbow') {
          const local = eventLocal(t, 38, 15);
          if (local >= 0 && local < 3.5) {
            const race = clamp((local - ride.index * 0.035) / 2.9, 0, 1);
            u = Math.pow(race, 1.22);
          } else {
            u = profileU(ride, (t * 0.018 + ride.index * 0.11) % 1);
          }
        } else {
          u = profileU(ride, (t * ride.speed + ride.offset + j / ride.count) % 1);
        }
        if (!Number.isFinite(u) || u < 0 || u > 1) u = 0;
        const p = ride.curve.getPointAt(clamp(u, 0, 1));
        p.y += ride.kind === 'mat' ? 0.35 : 0.48;
        if (ride.kind === 'raft') addRaft(riderBatch, p, ride.color);
        else if (ride.kind === 'mat') addMat(riderBatch, p, ride.color);
        else addRing(riderBatch, p, ride.color, ride.width > 3 ? 0.9 : 0.7, 14, t * 0.7);
      }
    }

    // Rings drifting around the lazy river.
    for (let i = 0; i < 18; i++) {
      const u = (t * 0.0105 + i / 18) % 1;
      const p = riverCurve.getPointAt(u);
      p.y = 0.67 + Math.sin(t * 1.3 + i) * 0.06;
      addRing(riderBatch, p, [palette.pink, palette.lemon, palette.sky, palette.mint][i % 4], 0.68, 12, t + i);
    }

    // Wave-pool rings and inflable beds.
    for (let i = 0; i < 17; i++) {
      const z = -8 + (i % 5) * 10.5 + Math.sin(t * 0.18 + i) * 1.2;
      const maxW = lerp(8, 46, smooth((z + 18) / 68));
      const x = Math.sin(i * 2.39) * maxW * 0.7 + Math.sin(t * 0.12 + i) * 0.8;
      const p = new THREE.Vector3(x, 0.7 + waveHeightAt(x, z, t), z);
      const tiltX = (waveHeightAt(x, z + 0.8, t) - waveHeightAt(x, z - 0.8, t)) * 0.32;
      const tiltZ = (waveHeightAt(x + 0.8, z, t) - waveHeightAt(x - 0.8, z, t)) * 0.32;
      if (i % 6 === 0) addRaft(riderBatch, p, [palette.pink, palette.lemon, palette.mint][i % 3], 1.35);
      else addRing(riderBatch, p, [palette.pink, palette.lemon, palette.sky, palette.mint][i % 4], 0.72, 14, t + i, tiltX, tiltZ);
    }

    // Rings riding the tower conveyors.
    for (const [x, z, h] of [[-91, -73, 28], [91, -73, 25], [9, -88, 43]]) {
      for (let i = 0; i < 4; i++) {
        const y = 1.5 + ((t * 1.25 + i * h / 4) % h);
        addRing(riderBatch, new THREE.Vector3(x + 0.85, y, z), i % 2 ? palette.pink : palette.white, 0.48, 10, t);
      }
    }
    riderBatch.commit();
  }

  const foamSeeds = [];
  function buildFoamSeeds() {
    for (let i = 0; i < 150; i++) {
      const v = i / 150;
      const z = lerp(-17, 49, v);
      const w = lerp(8, 46, smooth(v));
      foamSeeds.push({ type: 'shore', x: -w + 0.7, z, phase: rand() * TAU });
      foamSeeds.push({ type: 'shore', x: w - 0.7, z, phase: rand() * TAU });
    }
    for (let i = 0; i < 120; i++) {
      foamSeeds.push({ type: 'river', u: i / 120, side: i % 2 ? 1 : -1, phase: rand() * TAU });
    }
    for (let i = 0; i < 70; i++) {
      foamSeeds.push({ type: 'sand', x: range(-48, 48), z: range(49, 61), phase: rand() * TAU });
    }
  }

  function updateFoam(t) {
    foamBatch.reset();
    for (const s of foamSeeds) {
      if (s.type === 'shore') {
        const pulse = 0.65 + Math.sin(t * 1.2 + s.phase) * 0.2;
        foamBatch.set(s.x + Math.sin(t * 0.7 + s.phase) * 0.18, 0.55, s.z, 0.48 * pulse, 0.07, 0.48 * pulse, palette.foam);
      } else if (s.type === 'river') {
        const u = (s.u + t * 0.0105) % 1;
        const p = riverCurve.getPointAt(u);
        const tangent = riverCurve.getTangentAt(u);
        const lat = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
        p.addScaledVector(lat, s.side * (1.9 + Math.sin(t + s.phase) * 0.45));
        foamBatch.set(p.x, 0.54, p.z, 0.38, 0.06, 0.55, palette.foam, Math.atan2(tangent.x, tangent.z));
      } else {
        const a = 0.55 + Math.sin(t * 0.8 + s.phase) * 0.25;
        foamBatch.set(s.x, 0.42, s.z + Math.sin(t * 0.45 + s.phase) * 0.5, 0.55 * a, 0.06, 0.4 * a, palette.foam);
      }
    }
    const phase = t % 60;
    for (let i = 0; i < 4; i++) {
      const age = phase - (14 + i * 2);
      if (age > 0 && age < 10) {
        const z = -15 + age * 7.2;
        if (z < 49) {
          const w = lerp(8, 46, smooth((z + 18) / 68));
          for (let x = -w + 2; x < w - 1; x += 1.1) {
            const yy = 0.62 + waveHeightAt(x, z, t);
            foamBatch.set(x, yy, z + Math.sin(x * 1.7 + t) * 0.25, 0.62, 0.1, 0.55, palette.foam);
          }
        }
        if (z > 42) {
          const wash = clamp((z - 42) / 13, 0, 1);
          for (let x = -45; x <= 45; x += 1.25) {
            const zz = 50 + wash * 8.5 + Math.sin(x * 1.3 + t * 2.0) * 0.45;
            const s = 0.45 + wash * 0.35;
            foamBatch.set(x, 0.43, zz, s, 0.07, s * 0.75, palette.foam);
          }
        }
      }
    }
    // Foam at waterfall and slide outlets.
    for (const e of waterfallEmitters) {
      for (let i = 0; i < 22; i++) {
        const a = i / 22 * TAU;
        foamBatch.set(e.x + Math.cos(a) * (2.0 + hash(i) * 1.6), 0.58, e.z + 2.4 + Math.sin(a) * 2.0, 0.5, 0.08, 0.5, palette.foam);
      }
    }
    foamBatch.commit();
  }

  const particleEmitters = [];
  function addEmitter(e) { particleEmitters.push(e); }

  function buildEmitters() {
    for (const e of waterfallEmitters) addEmitter(e);
    for (const e of fountainEmitters) addEmitter(e);
    for (const e of surfEmitters) addEmitter(e);
    for (const e of hotSpringEmitters) addEmitter(e);
    addEmitter({ x: 0, y: 2.5, z: 83, kind: 'fountain', count: 90, spread: 3.2, life: 2.0, size: 0.24, power: 1.0, phase: 0 });
    addEmitter({ x: -40, y: 6.6, z: 68, kind: 'sprinkle', count: 36, spread: 3.0, life: 1.25, size: 0.2, power: 0.25, phase: 0, gate: 'arch' });
    addEmitter({ x: -104, y: 12.0, z: 81.2, kind: 'bucket', count: 150, spread: 4.0, life: 1.8, size: 0.32, power: 1.0, phase: 0, gate: 'bucket' });
    for (const [x, z] of [[-72, 28], [72, -28], [-52, 16], [54, -18]]) {
      addEmitter({ x, y: 1.0, z, kind: 'jet', count: 24, spread: 1.2, life: 1.1, size: 0.2, power: 0.65, phase: rand() * 3 });
    }
    for (const [x, y, z, col] of [[-116, 6.4, 80, palette.mint], [-92, 7.4, 80, palette.pink], [-110, 7.5, 75, palette.sky], [-98, 8.5, 83, palette.lemon]]) {
      addEmitter({ x, y, z, kind: 'jet', count: 28, spread: 0.8, life: 1.0, size: 0.18, power: 0.6, phase: rand() * 2 });
    }
    const exits = [
      [5, 1.2, -8, 4.5], [-20, 1.2, -12, 4.0], [-76, 1.2, -14, 4.0], [-118, 1.2, -14, 4.5],
      [-132, 1.2, 1, 4.0], [-53, 1.2, -58, 3.5], [104, 1.2, -4, 4.0], [88, 1.2, 21, 4.5]
    ];
    exits.forEach((e, i) => addEmitter({ x: e[0], y: e[1], z: e[2], kind: 'splash', count: 34, spread: e[3], life: 1.15, size: 0.25, power: 0.9, phase: i * 0.37 }));
    for (let i = 0; i < 4; i++) {
      addEmitter({ x: 124 + i * 5, y: 10.5, z: -28, kind: 'jet', count: 16, spread: 0.5, life: 0.8, size: 0.17, power: 0.85, phase: i * 0.2 });
    }
  }

  function emitterActive(e, t) {
    if (e.gate === 'bucket') {
      const p = (t + 12) % 18;
      return p > 8.15 && p < 10.7;
    }
    if (e.gate === 'arch') return Math.sin(t * 0.7) > -0.15;
    return true;
  }

  function updateParticles(t) {
    particleBatch.reset();
    streamBatch.reset();
    for (let ei = 0; ei < particleEmitters.length; ei++) {
      const e = particleEmitters[ei];
      if (!emitterActive(e, t)) continue;
      for (let i = 0; i < e.count; i++) {
        const n = ei * 431 + i * 17;
        const life = e.life * (0.72 + hash(n) * 0.56);
        const age = (t + hash(n + 1) * life + (e.phase || 0)) % life;
        const q = age / life;
        const a = hash(n + 2) * TAU;
        const r = hash(n + 3);
        let x = e.x, y = e.y, z = e.z;
        let sx = e.size, sy = e.size, sz = e.size;
        if (e.kind === 'fall') {
          x += (hash(n + 4) - 0.5) * e.spread;
          z += (hash(n + 5) - 0.5) * 0.8;
          y -= age * 5.8 + age * age * 2.2;
          sy = e.size * 1.8;
        } else if (e.kind === 'fountain') {
          const ring = Math.floor(i / 18);
          const ang = a + ring * 0.7;
          const beat = 0.68 + 0.32 * Math.sin(t * 1.05 - ring * 0.85);
          const power = e.power * (3.4 + ring * 0.7) * beat;
          x += Math.cos(ang) * age * (0.8 + r) * (0.8 + beat * 0.3);
          z += Math.sin(ang) * age * (0.8 + r) * (0.8 + beat * 0.3);
          y += power * age - 4.9 * age * age;
          sy = e.size * (1.2 + ring * 0.15);
        } else if (e.kind === 'sprinkle') {
          x += Math.cos(a) * age * e.spread * 0.55;
          z += Math.sin(a) * age * e.spread * 0.55;
          y += e.power * 1.8 * age - 4.9 * age * age;
        } else if (e.kind === 'jet') {
          x += Math.cos(a) * age * (0.4 + r * 0.7);
          z += Math.sin(a) * age * (0.4 + r * 0.7);
          y += e.power * 4.2 * age - 4.9 * age * age;
        } else if (e.kind === 'bubble') {
          x += Math.sin(age * 5 + a) * 0.12;
          z += Math.cos(age * 4 + a) * 0.12;
          y += age * 0.9;
          sx = sz = e.size * (0.7 + q * 0.6);
        } else if (e.kind === 'surf') {
          x += (hash(n + 4) - 0.5) * e.spread;
          z += (hash(n + 5) - 0.5) * 2.0 - age * 1.2;
          y += Math.sin(q * Math.PI) * (2.0 + hash(n + 6) * 2.4);
        } else if (e.kind === 'bucket') {
          x += (hash(n + 4) - 0.5) * e.spread * (0.35 + q);
          z += 1.0 + (hash(n + 5) - 0.5) * 2.2 + age * 1.1;
          y -= age * 4.5 + age * age * 3.0;
          sy = e.size * 1.7;
        } else if (e.kind === 'splash') {
          x += Math.cos(a) * age * (1.0 + r * 2.2);
          z += Math.sin(a) * age * (1.0 + r * 2.2) + age * 1.2;
          y += (1.4 + hash(n + 6) * 2.6) * age - 4.9 * age * age;
        }
        const fade = Math.sin(Math.PI * clamp(q, 0, 1));
        const scale = Math.max(0.03, fade * (0.65 + hash(n + 7) * 0.55));
        particleBatch.set(x, y, z, sx * scale, sy * scale, sz * scale, i % 5 === 0 ? palette.white : 0xd9fbff);
        if (e.kind === 'fall' && i % 3 === 0) {
          streamBatch.set(x, y, z, sx * 0.65, sy * 2.4, sz * 0.65, 0x9feeff);
        }
      }
    }
    // Moving highlights inside every slide trough.
    for (const ride of rides) {
      if (ride.special === 'funnel' || ride.special === 'bowl' || ride.special === 'upipe') continue;
      for (let j = 0; j < 2; j++) {
        const u = profileU(ride, (t * ride.speed * 1.65 + ride.offset + j * 0.47) % 1);
        const p = ride.curve.getPointAt(u);
        streamBatch.set(p.x, p.y - 0.08, p.z, 0.3, 0.12, 0.62, 0xd8fdff);
      }
    }
    // A visible voxel water curtain while the giant bucket pours.
    const bucketPhase = (t + 12) % 18;
    if (bucketPhase > 6.2 && bucketPhase < 8.15) {
      for (let i = 0; i < 20; i++) {
        const x = -105.8 + (i % 10) * 0.4;
        const y = 12.1 - ((t * 2.8 + i * 0.41) % 3.4);
        const z = 81.0 + Math.sin(i * 1.7) * 0.18;
        streamBatch.set(x, y, z, 0.18, 0.5, 0.18, 0xc9fbff);
      }
    }
    if (bucketPhase > 8.15 && bucketPhase < 10.7) {
      for (let i = 0; i < 86; i++) {
        const col = i % 9;
        const row = Math.floor(i / 9);
        const x = -105.7 + col * 0.43 + Math.sin(t * 5 + i) * 0.08;
        const y = 10.7 - ((row * 0.72 + t * 5.8) % 7.4);
        const z = 80.0 + row * 0.12 + Math.sin(t * 3 + i * 0.7) * 0.16;
        streamBatch.set(x, y, z, 0.4, 0.78, 0.4, i % 4 === 0 ? 0xffffff : 0x9feeff);
      }
      for (let i = 0; i < 24; i++) {
        const x = -113 + i * 0.75;
        const y = 4.2 - ((t * 4.0 + i * 0.31) % 3.2);
        streamBatch.set(x, y, 78.2, 0.55, 0.65, 0.28, 0xb9f8ff);
      }
    }
    particleBatch.commit();
    streamBatch.commit();
  }

  function updateFoliageAndFlags(t) {
    foliageBatch.reset();
    for (const crown of palmCrowns) {
      const sway = Math.sin(t * 0.72 + crown.phase) * 0.09;
      for (let f = 0; f < 7; f++) {
        const a = f / 7 * TAU + crown.phase + sway;
        const col = [palette.leaf, palette.leafDark, palette.green, 0x8bd957][f % 4];
        for (let s = 0; s < 6; s++) {
          const rad = (0.7 + s * 0.78) * crown.size;
          const y = crown.y + Math.sin(s / 5 * Math.PI) * 0.55 - s * 0.24;
          foliageBatch.set(
            crown.x + Math.cos(a) * rad,
            y + Math.sin(t * 1.1 + crown.phase + s) * 0.04,
            crown.z + Math.sin(a) * rad,
            (1.25 - s * 0.09) * crown.size, 0.25, 0.72 * crown.size, col, -a
          );
        }
      }
    }
    foliageBatch.commit();

    flagBatch.reset();
    for (const f of flagData) {
      const w = Math.sin(t * 2.2 + f.phase);
      flagBatch.set(f.x + w * 0.12, f.y + Math.sin(t * 1.7 + f.phase) * 0.08, f.z + w * 0.18,
        0.7 * f.scale, 0.42 * f.scale, 0.12, f.color, 0, 0, w * 0.18);
    }
    for (const c of curtainData) {
      const sway = Math.sin(t * 1.25 + c.phase) * 0.13;
      flagBatch.set(c.x + sway, c.y, c.z + sway * 0.35, 0.16, 3.2, 2.2, palette.white, 0, 0, sway * 0.06);
    }
    // Windsock on the Sky Tower.
    for (let i = 0; i < 10; i++) {
      const u = i / 9;
      const x = 5.8 + u * 7.5;
      const y = 61.0 + Math.sin(t * 1.8 - u * 4) * (0.12 + u * 0.24);
      const z = -82 + Math.sin(t * 1.3 - u * 3) * u * 0.5;
      flagBatch.set(x, y, z, 0.8, 0.72 - u * 0.34, 0.72 - u * 0.34, i % 2 ? palette.coral : palette.white, 0, 0, Math.sin(t * 1.8 - u * 4) * 0.12);
    }
    flagBatch.commit();
  }

  function updateCloudsAndBoats(t) {
    cloudBatch.reset();
    for (const cloud of clouds) {
      let x = cloud.center.x + t * cloud.speed;
      x = ((x + 520) % 1040) - 520;
      for (const b of cloud.blocks) {
        cloudBatch.set(x + b.x, cloud.center.y + b.y, cloud.center.z + b.z, b.sx, b.sy, b.sz, b.color);
      }
    }
    cloudBatch.commit();
    for (const b of boats) {
      b.group.position.x = b.baseX + Math.sin(t * 0.018 + b.phase) * 26;
      b.group.position.z = b.baseZ + Math.sin(t * 0.011 + b.phase) * 12;
      b.group.position.y = -0.9 + Math.sin(t * 0.65 + b.phase) * 0.12;
      b.group.rotation.z = Math.sin(t * 0.42 + b.phase) * 0.012;
    }
    for (const s of cloudShadows) {
      s.mesh.position.x = s.x + Math.sin(t * s.speed + s.phase) * 48;
      s.mesh.position.z = s.z + Math.cos(t * s.speed * 0.72 + s.phase) * 28;
      s.mesh.material.opacity = 0.085 + Math.sin(t * 0.035 + s.phase) * 0.018;
    }
  }

  function updateBucketAndLaunch(t) {
    const p = (t + 12) % 18;
    let rot = 0;
    if (p < 7) rot = Math.sin(t * 1.4) * 0.018;
    else if (p < 8) rot = -Math.sin((p - 7) / 1 * Math.PI) * 0.16;
    else if (p < 9.4) rot = smooth((p - 8) / 1.4) * 1.72;
    else if (p < 10.4) rot = 1.72 + Math.sin((p - 9.4) * 5) * 0.05;
    else if (p < 13.2) {
      const q = (p - 10.4) / 2.8;
      rot = (1 - smooth(q)) * 1.72 + Math.sin(q * Math.PI * 4) * (1 - q) * 0.18;
    }
    bucketPivot.rotation.x = rot;
    bucketWater.scale.y = p < 8 ? 0.25 + smooth(p / 8) * 0.75 : Math.max(0.03, 1 - (p - 8) / 1.2);
    bucketWater.position.y = p < 8 ? -0.9 + smooth(p / 8) * 1.6 : 0.7 - (p - 8) * 0.9;

    const launch = eventLocal(t, 41, 20);
    const open = launch > 0.55 && launch < 2.0 ? smooth((launch - 0.55) / 0.35) : launch >= 2.0 && launch < 4.4 ? 1 : 0;
    specialRides.launchDoor.rotation.x = -open * Math.PI * 0.52;
    launchLights.forEach((light, i) => {
      const on = launch > i * 0.18 && launch < 1.2 + i * 0.12;
      light.material.color.set(on ? (i === 2 ? palette.coral : palette.lemon) : 0x315a6b);
    });

    const race = eventLocal(t, 38, 15);
    const finishOrder = [2, 4, 1, 5, 0, 3];
    raceLights.forEach((light, lane) => {
      const rank = finishOrder.indexOf(lane);
      const on = race > 2.45 + rank * 0.1 && race < 4.2;
      light.material.color.set(on ? palette.lemon : 0x315a6b);
    });

    for (const wheel of waterWheels) wheel.group.rotation.z = t * wheel.speed;
  }

  function updateWaveScreen(t) {
    const phase = t % 60;
    let value, label;
    if (phase >= 14 && phase < 23) { value = 'ON'; label = '造浪进行中'; }
    else {
      const next = phase < 14 ? 14 - phase : 74 - phase;
      value = String(Math.ceil(next)).padStart(2, '0');
      label = '距离下一次造浪';
    }
    const sec = Math.floor(t * 2);
    if (sec === lastScreenSecond) return;
    lastScreenSecond = sec;
    const g = waveScreenContext;
    g.fillStyle = '#073f61';
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#0d5b7e';
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.arc(60 + i * 100, 220, 80, Math.PI, TAU);
      g.fill();
    }
    g.fillStyle = '#8ef1f2';
    g.font = '700 27px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.fillText(label, 256, 48);
    g.fillStyle = '#fff17b';
    g.font = '900 122px "Microsoft YaHei", sans-serif';
    g.fillText(value, 256, 170);
    g.fillStyle = '#d9fbff';
    g.font = '700 22px "Microsoft YaHei", sans-serif';
    g.fillText('CLEARSKY WAVE SYSTEM', 256, 222);
    waveScreenTexture.needsUpdate = true;
  }

  function updateScene(t) {
    for (const mat of waterMaterials) mat.uniforms.uTime.value = t;
    updateRiders(t);
    updateFoam(t);
    updateParticles(t);
    updateFoliageAndFlags(t);
    updateCloudsAndBoats(t);
    updateBucketAndLaunch(t);
    updateWaveScreen(t);
  }

  function buildExtraFlags() {
    const strings = [
      [-122, 96, -86, 96, 5.2], [72, 91, 156, 91, 5.8], [-58, 73, -38, 73, 5.0],
      [56, 42, 76, 42, 4.8], [-18, -34, 18, -34, 8.5]
    ];
    const cols = [palette.sky, palette.lemon, palette.pink, palette.mint, palette.white];
    for (const s of strings) {
      const [x1, z1, x2, z2, y] = s;
      voxelLine([x1, y, z1], [x2, y, z2], palette.white, 0.1, 'solid', 1.0);
      const len = Math.hypot(x2 - x1, z2 - z1);
      const n = Math.floor(len / 1.6);
      for (let i = 1; i < n; i++) {
        const u = i / n;
        flagData.push({
          x: lerp(x1, x2, u), y: y - 0.35, z: lerp(z1, z2, u),
          color: cols[i % cols.length], phase: i * 0.63 + x1, scale: 0.9
        });
      }
    }
  }

  // Build the entire park before the first frame.
  buildSky();
  buildTerrain();
  buildWavePool();
  buildRiver();
  buildEntrance();
  buildMountain();
  buildSlides();
  buildKidsZone();
  buildActivityAndSpa();
  buildFoodStreet();
  buildPlants();
  buildServices();
  buildSeaAndCity();
  buildCloudShadows();
  buildExtraFlags();
  Object.values(batches).forEach(batch => batch.build());
  buildFoamSeeds();
  buildEmitters();

  const views = [
    { name: '全景', pos: [210, 165, 245], target: [0, 8, -5], min: 80, max: 540, color: '#28b7ef' },
    { name: '入口大门与广场', pos: [46, 29, 148], target: [0, 7, 86], min: 16, max: 145, color: '#ffe16a' },
    { name: '超级造浪池与沙滩', pos: [73, 49, 98], target: [0, 2, 15], min: 24, max: 175, color: '#59dfea' },
    { name: '漂流河 · 瀑布与隧道', pos: [-102, 31, 66], target: [-55, 3, 8], min: 14, max: 145, color: '#77dfb4' },
    { name: '晴空塔与滑道山', pos: [76, 76, 12], target: [0, 34, -78], min: 26, max: 190, color: '#28b7ef' },
    { name: '垂直高速与发射舱', pos: [27, 57, -34], target: [5, 34, -67], min: 11, max: 100, color: '#ff8068' },
    { name: '回环与双螺旋', pos: [-34, 52, -28], target: [-7, 40, -63], min: 13, max: 110, color: '#b7a1f2' },
    { name: '彩虹竞速滑道', pos: [43, 51, -2], target: [0, 23, -42], min: 16, max: 135, color: '#ffdf58' },
    { name: '极限滑道区', pos: [-164, 51, 18], target: [-102, 15, -44], min: 22, max: 175, color: '#ff9fbd' },
    { name: '家庭滑道区', pos: [166, 47, 8], target: [103, 17, -59], min: 22, max: 165, color: '#77dfb4' },
    { name: '水上过山车', pos: [174, 47, 37], target: [116, 14, -25], min: 22, max: 165, color: '#28b7ef' },
    { name: '冲浪模拟器', pos: [148, 27, 57], target: [108, 3, 6], min: 13, max: 100, color: '#59dfea' },
    { name: '儿童戏水城堡', pos: [-61, 32, 128], target: [-104, 8, 78], min: 16, max: 115, color: '#ff9fbd' },
    { name: '活动池与浮板跳跳', pos: [-145, 30, 47], target: [-107, 2, 5], min: 13, max: 105, color: '#77dfb4' },
    { name: '温泉与私人凉亭', pos: [-172, 29, -2], target: [-147, 3, -27], min: 11, max: 90, color: '#b7a1f2' },
    { name: '餐饮街', pos: [151, 29, 129], target: [108, 4, 83], min: 13, max: 105, color: '#ff8068' },
    { name: '塔顶俯瞰', pos: [8, 70, -74], target: [0, 0, 26], min: 22, max: 180, color: '#ffe16a' }
  ];

  const viewToggle = document.getElementById('view-toggle');
  const viewPanel = document.getElementById('view-panel');
  const viewList = document.getElementById('view-list');
  const viewClose = document.getElementById('view-close');
  const currentViewLabel = document.getElementById('current-view');
  const viewIndexLabel = document.getElementById('view-index');
  let currentView = 0;
  let cameraTween = null;
  let exportState = null;

  views.forEach((view, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'view-card' + (i === 0 ? ' is-active' : '');
    button.style.setProperty('--card-color', view.color);
    button.innerHTML = `<span class="num">${String(i + 1).padStart(2, '0')}</span><span class="name">${view.name}</span><span class="swatch"></span>`;
    button.addEventListener('click', () => goToView(i));
    viewList.appendChild(button);
  });

  function setPanel(open) {
    viewPanel.hidden = !open;
    viewToggle.setAttribute('aria-expanded', String(open));
    if (open) {
      const active = viewList.children[currentView];
      if (active) active.scrollIntoView({ block: 'nearest' });
    }
  }

  function goToView(index, instant = false) {
    if (exportState) return;
    index = (index + views.length) % views.length;
    currentView = index;
    const view = views[index];
    currentViewLabel.textContent = view.name;
    viewIndexLabel.textContent = `${String(index + 1).padStart(2, '0')} / ${views.length}`;
    [...viewList.children].forEach((el, i) => el.classList.toggle('is-active', i === index));
    setPanel(false);
    controls.minDistance = view.min;
    controls.maxDistance = view.max;
    const toPos = new THREE.Vector3(...view.pos);
    const toTarget = new THREE.Vector3(...view.target);
    if (instant) {
      camera.position.copy(toPos);
      controls.target.copy(toTarget);
      controls.update();
      cameraTween = null;
      controls.enabled = true;
      return;
    }
    cameraTween = {
      fromPos: camera.position.clone(),
      fromTarget: controls.target.clone(),
      toPos,
      toTarget,
      start: performance.now(),
      duration: 1450
    };
    controls.enabled = false;
  }

  viewToggle.addEventListener('click', () => setPanel(viewPanel.hidden));
  viewClose.addEventListener('click', () => setPanel(false));
  window.addEventListener('keydown', (event) => {
    if (exportState) return;
    if (event.key === 'Escape') setPanel(false);
    else if (event.key === 'ArrowRight') { event.preventDefault(); goToView(currentView + 1); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); goToView(currentView - 1); }
    else if (/^[1-9]$/.test(event.key)) goToView(Number(event.key) - 1);
  });

  function updateCameraTween(now) {
    if (!cameraTween) return;
    const raw = clamp((now - cameraTween.start) / cameraTween.duration, 0, 1);
    const u = smooth(raw);
    camera.position.lerpVectors(cameraTween.fromPos, cameraTween.toPos, u);
    controls.target.lerpVectors(cameraTween.fromTarget, cameraTween.toTarget, u);
    camera.lookAt(controls.target);
    if (raw >= 1) {
      cameraTween = null;
      controls.enabled = true;
      controls.update();
    }
  }

  const tourShots = [
    { start: 0, end: 4.5, cam: [[270, 182, 315], [205, 151, 235]], target: [[0, 8, -5], [0, 10, -18]] },
    { start: 4.5, end: 9, cam: [[205, 151, 235], [-178, 148, 208]], target: [[0, 10, -18], [0, 12, -30]] },
    { start: 9, end: 13, cam: [[0, 7.0, 130], [0, 6.6, 74]], target: [[0, 6.7, 88], [0, 6.2, 12]] },
    { start: 13, end: 18, cam: [[0, 4.9, 57], [0, 4.3, 30]], target: [[0, 2.4, 22], [0, 2.6, -9]] },
    {
      start: 18, end: 23,
      river: { start: 0.80, end: 0.10 },
      cam: [[-80, 5.2, 49], [-75, 4.8, 14], [-73.5, 4.6, -5], [-61, 4.6, -39], [-30, 4.8, -48], [26, 4.8, -48]],
      target: [[-74, 3.2, 28], [-73, 3.0, 2], [-70, 3.0, -20], [-52, 3.2, -45], [-10, 3.2, -48], [39, 3.2, -48]]
    },
    { start: 23, end: 28, cam: [[45, 55, -20], [40, 40, -25], [35, 25, -30]], target: [[0, 38, -58], [0, 25, -55], [0, 8, -45]] },
    { start: 28, end: 32, followRide: '回环滑道', cam: [[-34, 50, -40], [-30, 46, -51], [-18, 40, -64]], target: [[-14, 43, -61], [-14, 43, -61], [-14, 40, -60]] },
    { start: 32, end: 36, cam: [[-103, 23, -1], [-89, 18, -12], [-67, 15, -21]], target: [[-76, 7, -27], [-76, 7, -27], [-76, 6, -27]] },
    { start: 36, end: 40, cam: [[-29, 44, -44], [-18, 29, -29], [0, 12, -7]], target: [[0, 32, -55], [0, 19, -31], [0, 2, -10]] },
    { start: 40, end: 44, cam: [[22, 57, -55], [38, 50, -28], [34, 44, -32], [24, 22, -24]], target: [[5, 51, -76], [5, 45, -70], [5, 31, -60], [5, 6, -18]] },
    {
      start: 44, end: 48,
      cam: [[88, 37, -88], [132, 30, -68], [152, 26, -44], [127, 18, -18], [104, 11, 9]],
      target: [[100, 24, -78], [135, 24, -60], [132, 16, -35], [109, 9, -8], [88, 4, 19]]
    },
    { start: 48, end: 52, cam: [[-82, 23, 103], [-91, 18, 92], [-102, 14, 84]], target: [[-104, 11, 79], [-104, 11, 79], [-104, 10, 79]] },
    {
      start: 52, end: 56,
      cam: [[136, 15, 31], [72, 11, 31], [-94, 12, 29], [-127, 10, 28]],
      target: [[108, 3, 6], [62, 3, 6], [-62, 3, 5], [-107, 3, 5]]
    },
    { start: 56, end: 60, cam: [[120, 70, -85], [64, 67, -80], [-54, 78, -24]], target: [[0, 4, 12], [0, 2, 26], [0, 0, 41]], easeOut: true }
  ];

  for (const shot of tourShots) {
    shot.camCurve = new THREE.CatmullRomCurve3(shot.cam.map(p => new THREE.Vector3(...p)), false, 'catmullrom', 0.25);
    shot.targetCurve = new THREE.CatmullRomCurve3(shot.target.map(p => new THREE.Vector3(...p)), false, 'catmullrom', 0.25);
  }

  function applyTour(t) {
    let shot = tourShots[tourShots.length - 1];
    for (const s of tourShots) {
      if (t >= s.start && t < s.end) { shot = s; break; }
    }
    let u = clamp((t - shot.start) / (shot.end - shot.start), 0, 1);
    if (shot.easeOut) u = 1 - Math.pow(1 - u, 1.65);
    if (shot.followRide) {
      const ride = rides.find(r => r.name === shot.followRide);
      const ru = lerp(0.08, 0.72, u);
      const p = ride.curve.getPointAt(ru);
      const tangent = ride.curve.getTangentAt(ru).normalize();
      let offset;
      if (shot.followRide === '回环滑道') {
        offset = new THREE.Vector3(0, 2.8, 11.5);
      } else {
        offset = new THREE.Vector3(0, 9.0, 13.0).addScaledVector(tangent, -2.0);
      }
      camera.position.copy(p).add(offset);
      controls.target.copy(p).addScaledVector(tangent, shot.followRide === '回环滑道' ? 0 : 3.2);
      if (shot.followRide === '回环滑道') controls.target.y += 0.25;
      camera.lookAt(controls.target);
      return;
    }
    if (shot.river) {
      let ru = shot.river.start + (shot.river.end - shot.river.start) * u;
      if (ru >= 1) ru -= 1;
      if (ru < 0) ru += 1;
      const p = riverCurve.getPointAt(ru);
      const ahead = riverCurve.getPointAt((ru + 0.028) % 1);
      camera.position.set(p.x, 4.7, p.z);
      controls.target.set(ahead.x, 1.8, ahead.z);
      camera.lookAt(controls.target);
      return;
    }
    camera.position.copy(shot.camCurve.getPoint(u));
    controls.target.copy(shot.targetCurve.getPoint(u));
    camera.lookAt(controls.target);
  }

  window.videoExport = {
    runs: ['tour'],
    async begin(run, options = {}) {
      if (run !== 'tour') throw new Error('Unknown export run: ' + run);
      const fps = clamp(Number(options.fps) || 60, 1, 60);
      const frames = Math.round(60 * fps);
      exportState = { fps, frames };
      cameraTween = null;
      controls.enabled = false;
      document.body.classList.add('exporting');
      setPanel(false);
      updateScene(0);
      applyTour(0);
      renderer.render(scene, camera);
      return { frames };
    },
    async frame(i) {
      if (!exportState) throw new Error('Call videoExport.begin() before frame().');
      const index = clamp(Math.round(Number(i) || 0), 0, exportState.frames - 1);
      const t = index / exportState.fps;
      updateScene(t);
      applyTour(t);
      renderer.render(scene, camera);
      renderer.getContext().finish();
      await Promise.resolve();
    },
    end() {
      exportState = null;
      document.body.classList.remove('exporting');
      controls.enabled = true;
      goToView(currentView, true);
    }
  };

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, w > 2600 ? 1.0 : 1.6));
    renderer.setSize(w, h, false);
  }
  window.addEventListener('resize', resize);

  const normalEpoch = performance.now();
  let firstFrame = true;
  function animate(now) {
    requestAnimationFrame(animate);
    if (exportState) return;
    const t = Math.max(0, (now - normalEpoch) / 1000);
    updateScene(t);
    updateCameraTween(now);
    if (!cameraTween) controls.update();
    renderer.render(scene, camera);
    if (firstFrame) {
      firstFrame = false;
      requestAnimationFrame(() => loading.classList.add('is-hidden'));
    }
  }

  updateScene(0);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
})();
