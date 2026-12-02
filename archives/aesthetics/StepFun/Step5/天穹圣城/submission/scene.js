(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  function fail(message) {
    $('loading').classList.add('done');
    $('error').hidden = false;
    $('error-message').textContent = message;
    console.error(message);
  }
  if (!window.THREE) { fail('Three.js 运行库未能载入。'); return; }

  const canvas = $('scene');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (error) {
    fail('当前浏览器无法创建 WebGL 场景：' + error.message);
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xb8c9d2, 0.00165);
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.4, 1800);
  camera.position.set(175, 108, 238);

  const clock = new THREE.Clock();
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const C = {
    stone: 0xe7ddc5, light: 0xf4ecd7, trim: 0xc9b995, oldStone: 0xa79e88,
    copper: 0x427c73, copperDark: 0x2d5d58, gold: 0xd7ae59, goldLight: 0xf0cf7b,
    terra: 0xa96046, terraDark: 0x7e4938, wood: 0x725039, woodLight: 0x9a7650,
    dark: 0x263638, glass: 0x6f9fa5, leaf: 0x4c704c, leafLight: 0x809662,
    grass: 0x78885c, flower: 0xc87d79, rock: 0x77766e, linen: 0xe9dfc5
  };

  function mulberry32(seed) {
    return function () {
      let t = seed += 0x6D2B79F5;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const random = mulberry32(18770421);
  const range = (a, b) => a + (b - a) * random();

  function canvasTexture(size, draw) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    draw(ctx, size);
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return texture;
  }

  const stoneTexture = canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#f4f1e8'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 4200; i++) {
      const v = 205 + Math.floor(random() * 45);
      ctx.fillStyle = `rgba(${v},${v - 3},${v - 9},${range(.025, .12)})`;
      ctx.fillRect(random() * s, random() * s, range(.4, 1.8), range(.4, 1.8));
    }
    ctx.strokeStyle = 'rgba(120,110,90,.07)'; ctx.lineWidth = .6;
    for (let i = 0; i < 9; i++) {
      ctx.beginPath(); ctx.moveTo(0, i * 16 + range(-3, 3));
      ctx.bezierCurveTo(35, i * 16 + range(-5, 5), 80, i * 16 + range(-5, 5), 128, i * 16 + range(-3, 3)); ctx.stroke();
    }
  });
  stoneTexture.wrapS = stoneTexture.wrapT = THREE.RepeatWrapping;
  stoneTexture.repeat.set(3, 3);

  const woodTexture = canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#b59a75'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {
      ctx.strokeStyle = `rgba(65,42,25,${range(.03, .16)})`; ctx.lineWidth = range(.3, 1.4);
      ctx.beginPath(); const y = random() * s; ctx.moveTo(0, y);
      ctx.bezierCurveTo(35, y + range(-4, 4), 85, y + range(-4, 4), 128, y + range(-2, 2)); ctx.stroke();
    }
  });
  woodTexture.wrapS = woodTexture.wrapT = THREE.RepeatWrapping;
  woodTexture.repeat.set(2, 2);

  const waterTexture = canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#86b7bd'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 70; i++) {
      ctx.strokeStyle = `rgba(235,250,244,${range(.04, .24)})`; ctx.lineWidth = range(.4, 1.4);
      ctx.beginPath(); const y = random() * s; ctx.moveTo(0, y);
      ctx.bezierCurveTo(30, y + range(-5, 5), 80, y + range(-5, 5), 128, y + range(-3, 3)); ctx.stroke();
    }
  });
  waterTexture.wrapS = waterTexture.wrapT = THREE.RepeatWrapping;
  waterTexture.repeat.set(3, 5);

  const cloudTexture = canvasTexture(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 34; i++) {
      const x = s * (.2 + random() * .6), y = s * (.36 + random() * .34), r = range(20, 58);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,.38)'); g.addColorStop(.5, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const shade = ctx.createRadialGradient(s * .5, s * .62, 4, s * .5, s * .58, s * .48);
    shade.addColorStop(0, 'rgba(255,255,255,.32)'); shade.addColorStop(.65, 'rgba(255,255,255,.14)'); shade.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shade; ctx.fillRect(0, 0, s, s);
  });

  const glowTexture = canvasTexture(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.12, 'rgba(225,248,255,.95)');
    g.addColorStop(.35, 'rgba(151,218,242,.36)'); g.addColorStop(1, 'rgba(116,196,232,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  });

  const mats = {
    stone: new THREE.MeshStandardMaterial({ color: 0xffffff, map: stoneTexture, roughness: .88, metalness: .02 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .36, metalness: .58 }),
    roof: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .55, metalness: .24 }),
    wood: new THREE.MeshStandardMaterial({ color: 0xffffff, map: woodTexture, roughness: .92 }),
    leaf: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .96 }),
    vine: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95 }),
    cloth: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9, side: THREE.DoubleSide }),
    crystal: new THREE.MeshStandardMaterial({ color: 0xd9f6ff, emissive: 0x59b9d7, emissiveIntensity: .85, roughness: .16, metalness: .12, transparent: true, opacity: .88 }),
    shadow: new THREE.MeshBasicMaterial({ color: 0x1d2b2d, transparent: true, opacity: .13, depthWrite: false })
  };

  const windUniforms = [];
  function addWind(material, strength, speed) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = { value: 0 };
      shader.uniforms.uWindGust = { value: 0 };
      shader.vertexShader = 'uniform float uWindTime;\nuniform float uWindGust;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          float windPhase = instanceMatrix[3].x * .17 + instanceMatrix[3].z * .13;
          float windMask = max(position.y + .5, 0.0);
          vec3 windDir = vec3(instanceMatrix[0].x, instanceMatrix[1].x, instanceMatrix[2].x);
          float windLen = length(windDir);
          if (windLen > .0001) windDir /= windLen;
          transformed += windDir * sin(uWindTime * ${speed.toFixed(3)} + windPhase) * ${strength.toFixed(3)} * windMask * (1.0 + uWindGust * 2.2);
          transformed.y += cos(uWindTime * ${(speed * .73).toFixed(3)} + windPhase * 1.3) * ${(strength * .18).toFixed(3)} * windMask;
        #endif
      `);
      windUniforms.push(shader.uniforms);
    };
    material.customProgramCacheKey = () => `wind-${strength}-${speed}`;
  }
  addWind(mats.leaf, .12, 1.15);
  addWind(mats.cloth, .22, 2.0);

  const geos = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
    cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
    cone: new THREE.ConeGeometry(1, 1, 14),
    cone4: new THREE.ConeGeometry(1, 1, 4),
    sphere: new THREE.SphereGeometry(1, 14, 10),
    ico: new THREE.IcosahedronGeometry(1, 1),
    crystal: new THREE.ConeGeometry(1, 1, 6),
    torus: new THREE.TorusGeometry(1, .11, 6, 18)
  };
  geos.roof = (() => {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array([
      -.5,0,-.5, .5,0,-.5, 0,1,-.5,
      .5,0,.5, -.5,0,.5, 0,1,.5,
      -.5,0,.5, -.5,0,-.5, 0,1,-.5,
      -.5,0,.5, 0,1,-.5, 0,1,.5,
      .5,0,-.5, .5,0,.5, 0,1,.5,
      .5,0,-.5, 0,1,.5, 0,1,-.5,
      -.5,0,-.5, -.5,0,.5, .5,0,.5,
      -.5,0,-.5, .5,0,.5, .5,0,-.5
    ]);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.computeVertexNormals();
    return g;
  })();

  class Batch {
    constructor() { this.map = new Map(); }
    add(kind, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, color = C.stone) {
      const key = kind + ':' + mat;
      if (!this.map.has(key)) this.map.set(key, { kind, mat, items: [] });
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
      const m = new THREE.Matrix4().compose(V(x, y, z), q, V(sx, sy, sz));
      this.map.get(key).items.push({ m, color: new THREE.Color(color) });
    }
    finish() {
      for (const data of this.map.values()) {
        const mesh = new THREE.InstancedMesh(geos[data.kind], mats[data.mat], data.items.length);
        data.items.forEach((it, i) => { mesh.setMatrixAt(i, it.m); mesh.setColorAt(i, it.color); });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.castShadow = data.mat !== 'shadow' && data.mat !== 'crystal' && data.mat !== 'water';
        mesh.receiveShadow = data.mat !== 'crystal' && data.mat !== 'water';
        mesh.computeBoundingSphere();
        scene.add(mesh);
      }
    }
  }
  const B = new Batch();
  const box = (x,y,z,sx,sy,sz,mat='stone',color=C.stone,rx=0,ry=0,rz=0) => B.add('box',mat,x,y,z,sx,sy,sz,rx,ry,rz,color);
  const cyl = (x,y,z,r,h,mat='stone',color=C.stone,rx=0,ry=0,rz=0,seg='cyl') => B.add(seg,mat,x,y,z,r,h,r,rx,ry,rz,color);
  const cone = (x,y,z,r,h,mat='roof',color=C.copper,rx=0,ry=0,rz=0,seg='cone') => B.add(seg,mat,x,y,z,r,h,r,rx,ry,rz,color);
  const sphere = (x,y,z,r,mat='stone',color=C.stone,sx=1,sy=1,sz=1) => B.add('sphere',mat,x,y,z,r*sx,r*sy,r*sz,0,0,0,color);
  const ico = (x,y,z,r,mat='leaf',color=C.leaf,sx=1,sy=1,sz=1) => B.add('ico',mat,x,y,z,r*sx,r*sy,r*sz,0,0,0,color);
  const torus = (x,y,z,r,mat='metal',color=C.gold,rx=0,ry=0,rz=0,tube=1) => B.add('torus',mat,x,y,z,r,r*tube,r,rx,ry,rz,color);

  const staticBuckets = new Map();
  function addStatic(geometry, mat, position = V(), rotation = V(), scale = V(1,1,1)) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    const m = new THREE.Matrix4().compose(position, new THREE.Quaternion().setFromEuler(new THREE.Euler(rotation.x, rotation.y, rotation.z)), scale);
    g.applyMatrix4(m);
    if (!staticBuckets.has(mat)) staticBuckets.set(mat, []);
    staticBuckets.get(mat).push(g);
  }
  function mergeGeometries(list) {
    let count = 0;
    for (const g of list) count += g.attributes.position.count;
    const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), uv = new Float32Array(count * 2);
    let po = 0, uo = 0;
    for (const g of list) {
      position.set(g.attributes.position.array, po);
      if (g.attributes.normal) normal.set(g.attributes.normal.array, po);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, uo);
      po += g.attributes.position.count * 3; uo += g.attributes.position.count * 2;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(position, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.computeBoundingSphere();
    return out;
  }
  function finishStatics() {
    for (const [mat, list] of staticBuckets) {
      const mesh = new THREE.Mesh(mergeGeometries(list), mats[mat]);
      mesh.castShadow = mat !== 'shadow'; mesh.receiveShadow = true; scene.add(mesh);
    }
  }

  function pointedShape(w, h) {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h * .55);
    s.quadraticCurveTo(w / 2, h * .82, 0, h);
    s.quadraticCurveTo(-w / 2, h * .82, -w / 2, h * .55); s.closePath();
    return s;
  }
  function archGeometry(w, h, depth, thickness = 0) {
    const shape = pointedShape(w, h);
    if (thickness > 0) {
      const iw = w - thickness * 2, ih = h - thickness * 1.45;
      const hole = new THREE.Path();
      hole.moveTo(-iw / 2, 0); hole.lineTo(-iw / 2, ih * .55);
      hole.quadraticCurveTo(-iw / 2, ih * .82, 0, ih);
      hole.quadraticCurveTo(iw / 2, ih * .82, iw / 2, ih * .55);
      hole.lineTo(iw / 2, 0); hole.closePath(); shape.holes.push(hole);
    }
    return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 8 });
  }
  function archFrame(w,h,depth,thickness,mat,pos,rot=V()) { addStatic(archGeometry(w,h,depth,thickness),mat,pos,rot); }
  function archInset(w,h,mat,pos,rot=V()) {
    const material = mat === 'dark' ? new THREE.MeshBasicMaterial({ color: 0x17282b, side: THREE.DoubleSide }) : mats[mat];
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(pointedShape(w,h), 10), material);
    mesh.position.copy(pos); mesh.rotation.set(rot.x,rot.y,rot.z); scene.add(mesh); return mesh;
  }

  const rockMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .98, metalness: .01, flatShading: true });
  function makeRock(x, z, topY, radius, depth, seed, detail = 44) {
    const rnd = mulberry32(seed), rings = Math.max(12, Math.round(depth / 2.4)), seg = detail;
    const positions = [], colors = [], indices = [];
    const rockColor = new THREE.Color();
    for (let j = 0; j <= rings; j++) {
      const t = j / rings;
      const baseR = radius * Math.pow(1 - t, .72) + .5;
      for (let i = 0; i < seg; i++) {
        const a = i / seg * Math.PI * 2;
        const n = Math.sin(a * 3 + seed) * .055 + Math.sin(a * 7 - seed * .3) * .035 + (rnd() - .5) * .055;
        const r = baseR * (1 + n * (1 + t * 1.8));
        const y = topY - t * depth + (rnd() - .5) * (1.0 + t * 1.8);
        positions.push(x + Math.sin(a) * r, y, z + Math.cos(a) * r);
        const band = Math.sin((topY - y) * .52 + Math.sin(a * 2) * .25) * .5 + .5;
        const shade = .73 + band * .12 + (rnd() - .5) * .1 - t * .08;
        rockColor.setRGB(shade * .61, shade * .60, shade * .55);
        if (t < .22 && rnd() > .62) rockColor.lerp(new THREE.Color(0x526348), .35);
        colors.push(rockColor.r, rockColor.g, rockColor.b);
      }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const a = j * seg + i, b = j * seg + (i + 1) % seg, c = (j + 1) * seg + i, d = (j + 1) * seg + (i + 1) % seg;
      indices.push(a,c,b, b,c,d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors,3)); g.setIndex(indices); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, rockMaterial); mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh);
    return mesh;
  }

  function addStrata(x,z,topY,radius,depth,count=9) {
    const mat = new THREE.LineBasicMaterial({ color: 0x414945, transparent: true, opacity: .24 });
    for (let j = 1; j < count; j++) {
      const t = j / count, r = radius * Math.pow(1 - t, .72) + .7, y = topY - t * depth;
      const pts = [];
      for (let i = 0; i <= 64; i++) {
        const a = i / 64 * Math.PI * 2;
        const rr = r * (1 + Math.sin(a * 5 + j) * .018);
        pts.push(V(x + Math.sin(a) * rr, y + Math.sin(a * 4 + j) * .35, z + Math.cos(a) * rr));
      }
      scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
    }
  }

  function addVine(x,y,z,length,seed) {
    const rnd = mulberry32(seed), pts = [];
    for (let i = 0; i < 7; i++) pts.push(V(x + Math.sin(i * .9 + seed) * .55 + (rnd()-.5)*.3, y - length * i / 6, z + Math.cos(i * .7 + seed) * .35));
    addStatic(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, .11, 4, false), 'vine');
    for (let i = 1; i < 6; i++) ico(pts[i].x + (rnd()-.5)*.8, pts[i].y, pts[i].z + .12, range(.28,.5), 'leaf', C.leaf, 1, .55, .8);
  }

  function addCrystal(x,y,z,s=1,count=7,hang=false) {
    for (let i = 0; i < count; i++) {
      const a = random() * Math.PI * 2, r = range(0, 2.2) * s, h = range(2.2, 7.5) * s * (i === 0 ? 1.35 : 1);
      B.add('crystal','crystal',x + Math.cos(a)*r,hang?y-h*.48:y+h*.48,z + Math.sin(a)*r,range(.35,.75)*s,h,range(.35,.75)*s,hang?Math.PI:range(-.22,.22),a,range(-.22,.22),i%2?0xaee8ef:0xd9f8ff);
    }
  }

  function addTree(x,y,z,s=1,type='olive') {
    cyl(x,y+1.7*s,z,.24*s,3.4*s,'wood',C.wood);
    if (type === 'cypress') {
      for (let i=0;i<3;i++) cone(x,y+(3.1+i*1.45)*s,z,(1.25-i*.22)*s,3.5*s,'leaf',i%2?C.leaf:C.leafLight);
    } else {
      ico(x,y+4.1*s,z,2.0*s,'leaf',C.leaf,1.15,.85,1);
      ico(x-1.25*s,y+3.6*s,z+.35*s,1.35*s,'leaf',C.leafLight);
      ico(x+1.15*s,y+3.8*s,z-.35*s,1.45*s,'leaf',C.leaf);
      ico(x+.2*s,y+5.0*s,z+.1*s,1.25*s,'leaf',C.leafLight);
    }
    cyl(x,y+.08*s,z,1.4*s,.12*s,'shadow',0x1d2b2d);
  }

  function addLamp(x,y,z,s=1) {
    cyl(x,y+1.55*s,z,.09*s,3.1*s,'metal',C.dark);
    box(x,y+3.18*s,z,.46*s,.58*s,.46*s,'metal',C.gold);
    cone(x,y+3.62*s,z,.38*s,.34*s,'metal',C.copperDark);
    sphere(x,y+3.18*s,z,.16*s,'metal',C.goldLight);
  }

  // Sky, light and atmosphere
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSun: { value: V(-.48,.34,-.62).normalize() } },
    vertexShader: `
      varying vec3 vDir;
      void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: `
      varying vec3 vDir; uniform vec3 uSun;
      float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float v=0.0,a=.5; for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+17.1;a*=.5;} return v; }
      void main(){
        vec3 d=normalize(vDir); float h=d.y;
        vec3 top=vec3(.20,.39,.58), horizon=vec3(.88,.77,.59), low=vec3(.63,.73,.78);
        vec3 col=mix(horizon,top,smoothstep(-.02,.72,h)); col=mix(low,col,smoothstep(-.32,.02,h));
        float sun=max(dot(d,uSun),0.0); col+=vec3(1.0,.72,.36)*pow(sun,180.0)*1.4; col+=vec3(1.0,.63,.28)*pow(sun,12.0)*.14;
        vec2 cp=d.xz/(abs(d.y)+.22)*1.5; float w=fbm(cp*1.4+vec2(4.2,1.7));
        float band=smoothstep(.52,.78,w)*smoothstep(.02,.3,h)*(1.0-smoothstep(.42,.78,h));
        col=mix(col,vec3(.92,.89,.81),band*.34);
        gl_FragColor=vec4(col,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 40, 24), skyMaterial); scene.add(sky);

  // Procedural reflection environment for copper, gold, glass and water
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 14), skyMaterial.clone()); envScene.add(envSky);
  const envSun = new THREE.Mesh(new THREE.SphereGeometry(7, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe2ad })); envSun.position.set(-42, 32, -58); envScene.add(envSun);
  const envGround = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), new THREE.MeshBasicMaterial({ color: 0x71818d })); envGround.rotation.x = -Math.PI / 2; envGround.position.y = -28; envScene.add(envGround);
  const envTarget = pmrem.fromScene(envScene, .045, .1, 220); scene.environment = envTarget.texture;
  envSky.geometry.dispose(); envSky.material.dispose(); envSun.geometry.dispose(); envSun.material.dispose(); envGround.geometry.dispose(); envGround.material.dispose(); pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xd6e8f2, 0x60586b, 1.55); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffdfac, 3.15);
  sun.position.set(-150, 205, 115); sun.castShadow = true;
  sun.shadow.mapSize.set(2048,2048); sun.shadow.camera.left=-175; sun.shadow.camera.right=175;
  sun.shadow.camera.top=175; sun.shadow.camera.bottom=-175; sun.shadow.camera.near=20; sun.shadow.camera.far=520;
  sun.shadow.bias=-.00025; sun.shadow.normalBias=.055; scene.add(sun);
  const fill = new THREE.DirectionalLight(0x9cbfe0, .72); fill.position.set(120,80,-130); scene.add(fill);
  scene.add(new THREE.AmbientLight(0x9fb5c5, .24));

  const beamMaterial = new THREE.MeshBasicMaterial({ color: 0xffe3aa, transparent: true, opacity: .022, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  function lightBeam(top,bottom,radius) {
    const len=top.distanceTo(bottom), g=new THREE.ConeGeometry(radius,len,24,1,true);
    const mesh=new THREE.Mesh(g,beamMaterial); mesh.position.copy(top).add(bottom).multiplyScalar(.5);
    mesh.quaternion.setFromUnitVectors(V(0,1,0),top.clone().sub(bottom).normalize()); scene.add(mesh);
  }
  lightBeam(V(-155,220,-50),V(-28,8,-12),22);
  lightBeam(V(-105,235,-120),V(30,12,-38),14);
  lightBeam(V(-195,210,45),V(18,5,30),18);

  const cloudLayers = [];
  function createCloudLayer(count, baseY, spread, minSize, maxSize, opacity, seed) {
    const rnd=mulberry32(seed), pos=new Float32Array(count*3), size=new Float32Array(count), phase=new Float32Array(count);
    for(let i=0;i<count;i++){
      const a=rnd()*Math.PI*2, r=Math.sqrt(rnd())*spread;
      pos[i*3]=Math.sin(a)*r; pos[i*3+1]=baseY+(rnd()-.5)*18; pos[i*3+2]=Math.cos(a)*r;
      size[i]=minSize+rnd()*(maxSize-minSize); phase[i]=rnd()*Math.PI*2;
    }
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(pos,3)); g.setAttribute('aSize',new THREE.BufferAttribute(size,1)); g.setAttribute('aPhase',new THREE.BufferAttribute(phase,1));
    const material=new THREE.ShaderMaterial({
      transparent:true, depthWrite:false, depthTest:true,
      uniforms:{ uMap:{value:cloudTexture}, uTime:{value:0}, uScale:{value:window.innerHeight*renderer.getPixelRatio()}, uOpacity:{value:opacity}, uFog:{value:new THREE.Color(0xb8c9d2)}, uFogDensity:{value:.00165} },
      vertexShader:`
        attribute float aSize; attribute float aPhase; uniform float uTime; uniform float uScale; varying vec2 vUv; varying float vDepth; varying float vPhase;
        void main(){
          vec3 p=position; p.x+=sin(uTime*.018+aPhase)*8.0+uTime*.11; p.z+=cos(uTime*.013+aPhase)*5.0;
          p.x=mod(p.x+520.0,1040.0)-520.0; p.z=mod(p.z+520.0,1040.0)-520.0;
          p.y+=sin(uTime*.09+aPhase)*1.2;
          vec4 mv=modelViewMatrix*vec4(p,1.0); vDepth=-mv.z; vUv=uv; vPhase=aPhase;
          gl_PointSize=clamp(aSize*uScale/max(vDepth,1.0),3.0,620.0); gl_Position=projectionMatrix*mv;
        }
      `,
      fragmentShader:`
        uniform sampler2D uMap; uniform float uOpacity; uniform vec3 uFog; uniform float uFogDensity; varying vec2 vUv; varying float vDepth; varying float vPhase;
        void main(){
          vec4 t=texture2D(uMap,vUv); if(t.a<.008) discard;
          float light=.72+.22*vUv.y+.05*sin(vPhase); vec3 col=mix(vec3(.57,.66,.76),vec3(1.0,.96,.85),light);
          float fog=1.0-exp(-uFogDensity*uFogDensity*vDepth*vDepth); col=mix(col,uFog,clamp(fog,0.0,.92));
          gl_FragColor=vec4(col,t.a*uOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });
    const points=new THREE.Points(g,material); points.frustumCulled=false; points.renderOrder=3; scene.add(points); cloudLayers.push(material); return points;
  }
  createCloudLayer(430,-47,430,34,88,.9,771);
  createCloudLayer(230,-60,520,55,125,.72,992);
  createCloudLayer(180,-36,300,18,52,.38,1337);

  const deckMaterial=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,
    uniforms:{uTime:{value:0},uFog:{value:new THREE.Color(0xb8c9d2)}},
    vertexShader:`varying vec3 vWorld; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vWorld=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader:`
      uniform float uTime; uniform vec3 uFog; varying vec3 vWorld;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      void main(){
        vec2 p=vWorld.xz*.018+vec2(uTime*.006,uTime*.003); float n=noise(p)*.55+noise(p*2.1)*.3+noise(p*4.3)*.15;
        float a=smoothstep(.27,.68,n)*.78; vec3 col=mix(vec3(.61,.70,.78),vec3(.96,.94,.87),smoothstep(.3,.8,n));
        float dist=length(vWorld.xz-cameraPosition.xz); col=mix(col,uFog,clamp(dist*.0008,0.0,.82));
        gl_FragColor=vec4(col,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const cloudDeck=new THREE.Mesh(new THREE.PlaneGeometry(1500,1500),deckMaterial); cloudDeck.rotation.x=-Math.PI/2; cloudDeck.position.y=-66; cloudDeck.renderOrder=1; scene.add(cloudDeck);

  const distantMat=new THREE.MeshStandardMaterial({color:0x718b9c,roughness:1,flatShading:true});
  function distantIsland(x,y,z,s) {
    const g=new THREE.ConeGeometry(1,1,9,4); const rock=new THREE.Mesh(g,distantMat); rock.scale.set(24*s,38*s,20*s); rock.rotation.z=Math.PI; rock.position.set(x,y-15*s,z); scene.add(rock);
    const top=new THREE.Mesh(new THREE.CylinderGeometry(15*s,17*s,3*s,12),distantMat); top.position.set(x,y+3*s,z); scene.add(top);
    for(let i=0;i<4;i++) { const tower=new THREE.Mesh(new THREE.ConeGeometry(2*s,12*s,6),distantMat); tower.position.set(x+(i-1.5)*5*s,y+10*s,z+(i%2)*3*s); scene.add(tower); }
  }
  distantIsland(-330,-12,-310,1.15); distantIsland(300,-25,-260,.9); distantIsland(-260,5,250,.72);

  // Main island and its ancient foundations
  makeRock(0,0,5,45,59,4201,64);
  addStrata(0,0,5,45,59,11);
  cyl(0,4.55,0,43.6,1.5,'stone',C.grass);
  cyl(0,5.15,0,44.2,.55,'stone',C.oldStone);
  addCrystal(0,-50,0,1.45,11,true);
  addCrystal(-18,-29,20,.72,6); addCrystal(20,-25,-12,.62,5); addCrystal(9,-40,12,.55,4);

  function rod(a,b,r,mat='stone',color=C.stone,seg='cyl') {
    const dir=b.clone().sub(a), len=dir.length(), mid=a.clone().add(b).multiplyScalar(.5);
    const q=new THREE.Quaternion().setFromUnitVectors(V(0,1,0),dir.normalize());
    const e=new THREE.Euler().setFromQuaternion(q);
    cyl(mid.x,mid.y,mid.z,r,len,mat,color,e.x,e.y,e.z,seg);
  }
  function chain(x,y,z,count=18,spacing=1.25,r=.62) {
    for(let i=0;i<count;i++) torus(x+Math.sin(i*.33)*.22,y-i*spacing,z+Math.cos(i*.27)*.18,r,'metal',0x514f45,i%2?0:Math.PI/2,0,i%2?Math.PI/2:0,1);
  }
  chain(-17,-8,32,20,1.28,.68); chain(17,-9,31,18,1.3,.66);
  for(const side of [-1,1]) {
    for(let k=0;k<4;k++) {
      const pts=[V(side*(16+k*.7),-7-k*2.5,31.8),V(side*(12+k*1.3),-14-k*3,28),V(side*(18-k*.5),-25-k*2.5,21),V(side*(13+k),-37-k*1.5,12)];
      addStatic(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),18,.28,5,false),'wood');
    }
  }

  // Guardian niche and the older arch in the rock
  archInset(12,18,'dark',V(0,-27,32.4));
  archFrame(14,20,1.8,1.5,'stone',V(0,-27,31.5));
  archFrame(11.4,17.2,.6,.55,'trim' in mats?'trim':'stone',V(0,-26.6,33.1));
  box(0,-26.7,33.2,10,1.1,3,'stone',C.oldStone);
  cyl(0,-22.8,33.5,2.05,7.4,'stone',0xb7ae96);
  cone(0,-18.4,33.5,2.65,3.1,'stone',0xc5bba2);
  sphere(0,-15.7,33.5,1.38,'stone',0xc9c0a7,1,.92,.9);
  cyl(0,-16.15,33.5,1.5,.42,'metal',C.gold);
  rod(V(-1.7,-20.8,33.5),V(-3.5,-17.2,34.2),.48,'stone',0xb9b098);
  rod(V(1.7,-20.8,33.5),V(3.5,-17.2,34.2),.48,'stone',0xb9b098);
  rod(V(3.7,-26,34.1),V(3.7,-13.5,34.1),.19,'metal',C.gold);
  torus(3.7,-13.1,34.1,.62,'metal',C.gold,0,0,0,1);
  for(let i=0;i<7;i++) ico(range(-5,5),-26+range(0,18),33.8,range(.25,.65),'leaf',C.leaf,1,.5,.4);

  archInset(7,11,'dark',V(-21,-24,28.1),V(0,-.55,0));
  archFrame(8.6,12.4,1.2,.8,'stone',V(-21,-24,27.5),V(0,-.55,0));
  for(const dx of [-3.3,3.3]) {
    const p=V(-21+dx*Math.cos(-.55),-24,27.5-dx*Math.sin(-.55));
    cyl(p.x,-20.8,p.z,.48,6.4,'stone',C.oldStone); box(p.x,-23.9,p.z,1.3,.6,1.3,'stone',C.trim);
  }
  for(const dx of [-1.7,0,1.7]) {
    const p=V(-21+dx*Math.cos(-.55)+Math.sin(.55)*2.0,-24,27.5-dx*Math.sin(-.55)-Math.cos(.55)*2.0);
    cyl(p.x,-21.2,p.z,.32,5.6,'stone',C.oldStone); box(p.x,-24,p.z,.85,.35,.85,'stone',C.trim);
  }

  const stairPath=[V(-32,1,26),V(-27,-7,30),V(-33,-15,26),V(-26,-23,22),V(-30,-30,17)];
  for(let k=0;k<stairPath.length-1;k++) {
    const a=stairPath[k],b=stairPath[k+1], n=8;
    for(let i=0;i<n;i++) {
      const p=a.clone().lerp(b,i/n); const d=b.clone().sub(a); const ry=Math.atan2(d.x,d.z);
      box(p.x,p.y,p.z,2.4,.42,.85,'stone',i%2?C.stone:C.trim,0,ry,0);
    }
  }
  const wp=stairPath[stairPath.length-1];
  for(let i=0;i<7;i++) box(wp.x+i*.65,wp.y,wp.z, .62,.22,2.6,'wood',C.woodLight);
  rod(V(wp.x,wp.y,wp.z-1.2),V(wp.x+4.2,wp.y,wp.z-1.2),.08,'wood',C.wood);
  for(let i=0;i<4;i++) rod(V(wp.x+i*1.3,wp.y,wp.z-1.2),V(wp.x+i*1.3,wp.y+1.2,wp.z-1.2),.06,'wood',C.wood);

  for(let i=0;i<28;i++) {
    const a=random()*Math.PI*2, y=range(-3,-22), r=45*Math.pow(1-(5-y)/59,.72)+1;
    addVine(Math.sin(a)*r,y,Math.cos(a)*r,range(4,11),i+91);
  }
  for(let i=0;i<18;i++) {
    const a=random()*Math.PI*2,r=range(49,66),y=range(-34,-6);
    ico(Math.sin(a)*r,y,Math.cos(a)*r,range(.5,1.8),'stone',0x77766e,1,range(.6,1.4),1);
  }

  // Ring wall, towers and the great gate
  function wallArc(start,end,segments) {
    for(let i=0;i<segments;i++) {
      const a0=start+(end-start)*i/segments,a1=start+(end-start)*(i+1)/segments,a=(a0+a1)/2;
      const len=42.8*(a1-a0)*.99, x=Math.sin(a)*42.8,z=Math.cos(a)*42.8;
      box(x,9.7,z,len,9.4,2.25,'stone',i%4===0?C.trim:C.stone,0,a,0);
      box(x,14.55,z,len+.05,.45,2.65,'stone',C.light,0,a,0);
      box(x,15.25,z,len*.46,1.35,2.45,'stone',C.stone,0,a,0);
      if(i%3===0) box(Math.sin(a)*44.0,8.3,Math.cos(a)*44.0,1.0,7.2,2.1,'stone',C.trim,0,a,0);
    }
  }
  wallArc(.19,Math.PI*2-.19,92);
  for(let i=0;i<12;i++) {
    const a=i/12*Math.PI*2;
    if(Math.abs(Math.atan2(Math.sin(a),Math.cos(a)))<.24) continue;
    const x=Math.sin(a)*42.8,z=Math.cos(a)*42.8;
    cyl(x,11.7,z,2.65,13.2,'stone',C.stone); cyl(x,18.35,z,2.95,.5,'stone',C.trim);
    cone(x,20.55,z,3.25,4.0,'roof',C.copper); sphere(x,22.7,z,.28,'metal',C.gold);
    cyl(x,24.2,z,.075,3.0,'metal',C.dark);
  }

  function gateTower(x) {
    cyl(x,12.1,42.7,3.25,14.2,'stone',C.stone); cyl(x,19.35,42.7,3.55,.55,'stone',C.trim);
    cone(x,21.65,42.7,3.9,4.2,'roof',C.copper); sphere(x,23.9,42.7,.3,'metal',C.gold);
    cyl(x,25.3,42.7,.08,2.8,'metal',C.dark);
  }
  gateTower(-6.4); gateTower(6.4);
  archFrame(10.3,12.8,1.4,1.15,'stone',V(0,5.0,42.8));
  archFrame(8.9,11.7,.65,.48,'stone',V(0,5.0,44.0));
  box(-2.55,8.8,44.75,3.5,7.2,.32,'wood',C.wood,0,-.72,0);
  box(2.55,8.8,44.75,3.5,7.2,.32,'wood',C.wood,0,.72,0);
  torus(0,16.9,44.9,1.05,'metal',C.gold,0,0,0,1);
  for(let i=0;i<8;i++) {
    const a=i/8*Math.PI*2; sphere(Math.sin(a)*.72,16.9+Math.cos(a)*.72,45.0,.16,'metal',C.goldLight);
  }
  cyl(0,2.1,49.5,9.2,1.7,'stone',C.oldStone); cyl(0,3.0,49.5,8.8,.35,'stone',C.trim);
  for(let i=0;i<8;i++) box(0,2.65-i*.32,52+i*.68,7.2,.36,.75,'stone',C.stone);
  for(const x of [-4.2,4.2]) { rod(V(x,3.3,51.5),V(x,5.3,44.5),.1,'metal',C.gold); }
  for(let i=0;i<17;i++){const a=.23+i*.036,r=39.4,x=Math.sin(a)*r,z=Math.cos(a)*r,y=5.2+i*.56;box(x,y,z,2.3,.32,.78,'stone',i%2?C.stone:C.trim,0,a,0);if(i%3===0)cyl(x+Math.cos(a)*1.05,y+.65,z-Math.sin(a)*1.05,.05,1.3,'metal',C.dark);}
  for(let i=0;i<13;i++){const t=i/12,x=THREE.MathUtils.lerp(12,23,t),z=THREE.MathUtils.lerp(38,31,t),y=THREE.MathUtils.lerp(5.3,14.4,t);box(x,y,z,3.0,.28,1.05,'stone',i%2?C.stone:C.trim,0,-.62,0);}

  // Cantilevered viewing balconies
  for(const a of [-1.12,2.18]) {
    const x=Math.sin(a)*45,z=Math.cos(a)*45;
    cyl(x,11.8,z,3.5,.7,'stone',C.stone); cyl(x,10.9,z,3.0,1.2,'stone',C.oldStone);
    for(let i=0;i<12;i++) { const aa=i/12*Math.PI*2; cyl(x+Math.sin(aa)*3.25,12.65,z+Math.cos(aa)*3.25,.07,1.25,'metal',C.dark); }
    torus(x,13.25,z,3.25,'metal',C.dark,Math.PI/2,0,0,.045);
    rod(V(x-Math.cos(a)*4,10.5,z+Math.sin(a)*4),V(x,11.5,z),.32,'stone',C.trim);
    box(x,12.45,z,1.8,.22,.55,'wood',C.wood,0,a,0);
  }

  // Terraces, retaining walls and planted edges
  cyl(0,7.7,0,38.2,5.2,'stone',C.stone);
  cyl(0,10.45,0,38.5,.5,'stone',C.trim);
  cyl(0,12.9,0,31.3,5.0,'stone',C.stone);
  cyl(0,15.55,0,31.6,.5,'stone',C.trim);
  cyl(0,19.2,0,26.2,7.2,'stone',C.stone);
  cyl(0,22.9,0,26.5,.55,'stone',C.light);
  cyl(0,23.25,0,24.8,.3,'stone',C.trim);
  for(let i=0;i<44;i++) {
    const a=i/44*Math.PI*2;
    box(Math.sin(a)*31.0,13.1,Math.cos(a)*31.0,1.0,4.3,1.2,'stone',i%2?C.stone:C.trim,0,a,0);
    if(i%2===0) {
      ico(Math.sin(a)*31.3,15.4,Math.cos(a)*31.3,1.1,'leaf',C.leaf,1,.55,1);
      for(let j=0;j<3;j++) sphere(Math.sin(a+.018*j)*31.5,14.7-j*.45,Math.cos(a+.018*j)*31.5,.22,'leaf',j%2?C.flower:C.goldLight);
    }
  }
  for(let i=0;i<30;i++) {
    const a=i/30*Math.PI*2;
    if(Math.abs(Math.atan2(Math.sin(a),Math.cos(a)))<.26) continue;
    addTree(Math.sin(a)*28.7,15.8,Math.cos(a)*28.7,range(.62,.9),'cypress');
  }

  function addStatue(x,y,z,s=1,rot=0,pose=0) {
    box(x,y+.45*s,z,1.7*s,.9*s,1.7*s,'stone',C.trim,0,rot,0);
    cyl(x,y+2.15*s,z,.62*s,2.8*s,'stone',0xd2c8af);
    cone(x,y+4.0*s,z,.92*s,2.0*s,'stone',0xded4bb);
    sphere(x,y+5.45*s,z,.48*s,'stone',0xd8cfb8);
    const left=pose%2?V(-1.0,4.7,0):V(-.8,4.4,.1), right=pose%3?V(1.0,4.8,0):V(.7,3.7,.3);
    const tr=(lx,ly,lz)=>V(x+(lx*Math.cos(rot)+lz*Math.sin(rot))*s,y+ly*s,z+(-lx*Math.sin(rot)+lz*Math.cos(rot))*s);
    rod(tr(-.55,4.4,0),tr(left.x,left.y,left.z),.18*s,'stone',0xd2c8af);
    rod(tr(.55,4.4,0),tr(right.x,right.y,right.z),.18*s,'stone',0xd2c8af);
    if(pose%2===0) rod(tr(.85,1,.25),tr(.85,5.2,.25),.09*s,'metal',C.gold);
  }

  // Grand stair and ceremonial plaza
  for(let i=0;i<26;i++) {
    const t=i/25,z=38-t*13.5,y=10.55+t*12.2;
    box(0,y,z,9.2,.48,.62,'stone',i%3?C.stone:C.light);
    if(i%2===0) for(const x of [-4.8,4.8]) { box(x,y+.65,z,.28,1.3,.28,'stone',C.trim); sphere(x,y+1.38,z,.18,'metal',C.gold); }
  }
  for(const t of [.34,.68]) { const z=38-t*13.5,y=10.55+t*12.2; box(0,y+.05,z,10.4,.5,1.7,'stone',C.trim); }
  for(const z of [36,31,26]) for(const x of [-6.3,6.3]) addLamp(x,10.5+(38-z)/13.5*12.2,z,.85);
  for(let i=0;i<6;i++) addStatue(i<3?-6.4:6.4,11.2+(i%3)*3.8,35-(i%3)*4.2,.82,i<3?Math.PI:0,i);

  cyl(0,23.42,0,22.9,.18,'stone',0xd9cfb7);
  for(let i=0;i<16;i++) {
    const a=i/16*Math.PI*2; box(Math.sin(a)*11.2,23.54,Math.cos(a)*11.2,.09,.035,20.5,'stone',C.trim,0,a,0);
  }
  for(let i=0;i<8;i++) {
    const a=i/8*Math.PI*2; box(Math.sin(a)*3.1,23.57,Math.cos(a)*3.1,.34,.05,5.8,'metal',C.gold,0,a,0);
  }
  torus(0,23.6,0,2.1,'metal',C.gold,Math.PI/2,0,0,.08);
  sphere(0,23.64,0,.55,'metal',C.goldLight,1,.18,1);

  const cloudShadows=[];
  const cloudShadowMaterial=new THREE.MeshBasicMaterial({map:cloudTexture,color:0x33465a,transparent:true,opacity:.11,depthWrite:false,blending:THREE.MultiplyBlending,side:THREE.DoubleSide});
  for(const cfg of [[-5,23.76,-2,17,12],[10,15.98,14,13,9],[-16,10.88,20,11,8]]) {
    const mesh=new THREE.Mesh(new THREE.CircleGeometry(1,48),cloudShadowMaterial);mesh.rotation.x=-Math.PI/2;mesh.position.set(cfg[0],cfg[1],cfg[2]);mesh.scale.set(cfg[3],cfg[4],1);mesh.renderOrder=2;scene.add(mesh);cloudShadows.push({mesh,baseX:cfg[0],baseZ:cfg[2],phase:random()*Math.PI*2});
  }

  // Dedicated solid materials for merged hero architecture
  mats.stoneSolid = new THREE.MeshStandardMaterial({ color: C.stone, map: stoneTexture, roughness: .86 });
  mats.trimSolid = new THREE.MeshStandardMaterial({ color: C.trim, roughness: .8 });
  mats.copperSolid = new THREE.MeshStandardMaterial({ color: C.copper, roughness: .5, metalness: .32 });
  mats.goldSolid = new THREE.MeshStandardMaterial({ color: C.gold, roughness: .28, metalness: .72 });
  mats.woodSolid = new THREE.MeshStandardMaterial({ color: C.wood, map: woodTexture, roughness: .9 });
  mats.water = new THREE.MeshPhysicalMaterial({ color: 0x82b9bd, map: waterTexture, roughness: .18, metalness: .08, transparent: true, opacity: .82, clearcoat: .8, clearcoatRoughness: .15 });

  function addHouse(x,z,baseY,w,d,h,roofColor,rot,variant=0) {
    const cs=Math.cos(rot),sn=Math.sin(rot);
    const p=(lx,ly,lz)=>V(x+lx*cs+lz*sn,baseY+ly,z-lx*sn+lz*cs);
    const wallColor=variant%3===0?0xe1d3b7:variant%3===1?0xeee5cf:0xd8cbb2;
    const q=p(0,h/2,0); box(q.x,q.y,q.z,w,h,d,'stone',wallColor,0,rot,0);
    box(q.x,baseY+.35,q.z,w+.15,.5,d+.15,'stone',C.trim,0,rot,0);
    box(q.x,baseY+h-.25,q.z,w+.25,.35,d+.25,'stone',C.light,0,rot,0);
    B.add('roof','roof',x,baseY+h,z,w+.55,range(1.7,2.6),d+.55,0,rot,0,roofColor);
    const ridge=p(0,h+1.55,0); box(ridge.x,ridge.y,ridge.z,.16,.16,d+.7,'metal',C.copperDark,0,rot,0);
    if(variant%3===0){
      const dp=p(0,h+.75,d*.27);box(dp.x,dp.y,dp.z,1.25,1.35,1.15,'stone',C.light,0,rot,0);
      B.add('roof','roof',dp.x,dp.y+.67,dp.z,1.55,.85,1.45,0,rot,0,C.copper);
      const dw=p(0,h+.82,d*.27+.61);box(dw.x,dw.y,dw.z,.62,.72,.08,'stone',0x40585a,0,rot,0);
    }
    const stories=h>5.8?3:2;
    for(let s=0;s<stories;s++) {
      const wy=1.65+s*2.05;
      for(const lx of [-w*.28,w*.28]) {
        const wp=p(lx,wy,d/2+.06); box(wp.x,wp.y,wp.z,1.05,1.35,.13,'stone',C.trim,0,rot,0);
        const wd=p(lx,wy,d/2+.14); box(wd.x,wd.y,wd.z,.72,1.02,.08,'stone',0x40585a,0,rot,0);
        box(wd.x,wd.y,wd.z,.07,1.02,.1,'metal',C.gold,0,rot,0);
      }
      for(const lz of [-d*.25,d*.25]) {
        const wp=p(w/2+.06,wy,lz); box(wp.x,wp.y,wp.z,.13,1.25,.85,'stone',C.trim,0,rot,0);
        const wd=p(w/2+.14,wy,lz); box(wd.x,wd.y,wd.z,.08,.95,.58,'stone',0x40585a,0,rot,0);
      }
    }
    const door=p(0,1.05,d/2+.1); box(door.x,door.y,door.z,1.05,2.1,.16,'wood',C.wood,0,rot,0);
    sphere(door.x+.32,door.y,door.z+.12,.07,'metal',C.gold);
    const ch=p(w*.28,h+1.55,-d*.18); box(ch.x,ch.y,ch.z,.65,2.1,.65,'stone',C.oldStone,0,rot,0);
    box(ch.x,ch.y+1.1,ch.z,.85,.22,.85,'stone',C.trim,0,rot,0);
    if(variant%4===0) {
      const bal=p(0,3.15,d/2+.65); box(bal.x,bal.y,bal.z,w*.65,.18,1.25,'wood',C.woodLight,0,rot,0);
      for(let i=0;i<5;i++) { const rp=p(-w*.28+i*w*.14,3.75,d/2+1.18); cyl(rp.x,rp.y,rp.z,.035,1.2,'metal',C.dark); }
      box(bal.x,4.33,bal.z,w*.67,.07,.07,'metal',C.dark,0,rot,0);
    }
    if(variant%5===0) {
      const aw=p(0,2.75,d/2+.9); B.add('roof','cloth',aw.x,aw.y,aw.z,w*.72,.12,1.7,0,rot,-.12,variant%2?C.terra:C.copper);
    }
  }

  for(let i=0;i<68;i++) {
    const a=i/68*Math.PI*2+range(-.018,.018), r=range(32.3,37.2);
    const norm=Math.atan2(Math.sin(a),Math.cos(a));
    if(Math.abs(norm)<.27) continue;
    if(norm<-.36 && norm>-.82) continue;
    if(norm>.7 && norm<1.9) continue;
    addHouse(Math.sin(a)*r,Math.cos(a)*r,10.75,range(3.7,5.4),range(4.0,6.0),range(4.8,7.2),random()>.34?C.copper:C.terra,-a+Math.PI/2,i);
  }
  for(let i=0;i<12;i++) {
    const a=range(.2,2.9),r=range(27.8,30.2);
    if(a>.9&&a<1.9) continue;
    addHouse(Math.sin(a)*r,Math.cos(a)*r,15.85,range(3.4,4.5),range(3.8,5.0),range(4.4,6.0),random()>.45?C.terra:C.copper,-a+Math.PI/2,i+80);
  }

  // Market square, fountain and canvas stalls
  const smokePuffs=[];
  cyl(-17,10.85,25,7.2,.28,'stone',0xcfc4aa);
  cyl(-17,11.55,25,2.25,.7,'stone',C.trim); cyl(-17,11.95,25,1.95,.18,'water',0x82b9bd);
  cyl(-17,13.2,25,.32,2.4,'stone',C.light); sphere(-17,14.55,25,.55,'stone',C.light);
  cone(-17,15.0,25,.9,.55,'stone',C.trim);
  const stallColors=[0xb95f4e,0xd1a14e,0x5e8b83,0x7d7597,0xc17b55,0x72906c];
  for(let i=0;i<7;i++) {
    const a=i/7*Math.PI*2, x=-17+Math.sin(a)*5.1,z=25+Math.cos(a)*5.1,rot=a;
    box(x,11.55,z,2.6,.85,1.45,'wood',C.woodLight,0,rot,0);
    for(const dx of [-1.1,1.1]) cyl(x+Math.cos(rot)*dx,12.9,z-Math.sin(rot)*dx,.055,2.7,'wood',C.wood);
    B.add('cone4','cloth',x,14.45,z,2.0,.85,1.75,0,rot+Math.PI/4,0,stallColors[i%stallColors.length]);
    for(let j=0;j<5;j++) sphere(x+range(-.8,.8),12.15,z+range(-.45,.45),.16,'stone',[0xc66d4d,0xd6b65e,0x809455][j%3]);
  }
  addTree(-23,10.9,20,.9,'olive'); addTree(-11,10.9,29,.75,'olive');
  for(let i=0;i<3;i++){const x=-20.5+i*1.0,z=28.5;cone(x,12.15,z,.42,.34,'wood',C.woodLight,0,i*.4,Math.PI,'cone4');for(let j=0;j<4;j++)sphere(x+range(-.22,.22),12.36,z+range(-.22,.22),.12,'stone',[0xc66d4d,0xd6b65e,0x809455][j%3]);}
  box(-26,13.0,30,5.2,4.5,4.2,'stone',0xd8cbb2);B.add('roof','roof',-26,15.25,30,5.8,1.8,4.8,0,0,0,C.terra);
  box(-26,12.0,32.15,2.2,3.2,.2,'wood',C.wood);box(-23.7,16.2,29.6,.8,3.0,.8,'stone',C.oldStone);
  for(let i=0;i<7;i++){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:cloudTexture,color:0x7d8380,transparent:true,opacity:.16,depthWrite:false}));s.position.set(-23.7,17.2+i*.8,29.6);s.scale.set(1.4+i*.35,1.2+i*.3,1);s.userData.phase=i/7;scene.add(s);smokePuffs.push(s);}
  archFrame(5.2,5.3,1.4,.55,'stoneSolid',V(-9.5,10.8,32.5));box(-9.5,16.4,32.5,6.2,2.2,3.0,'stone',C.stone);B.add('roof','roof',-9.5,17.5,32.5,6.8,1.3,3.6,0,0,0,C.copper);
  rod(V(-23.4,15.0,32.4),V(-23.4,13.7,32.4),.05,'metal',C.dark);box(-23.4,13.2,32.5,1.25,.9,.12,'wood',C.woodLight);torus(-23.4,13.2,32.58,.34,'metal',C.gold,0,0,0,1);
  const lane=[V(-12,10.9,30),V(3,15.9,25),V(15,15.9,20)];
  for(let k=0;k<lane.length-1;k++)for(let i=0;i<10;i++){const p=lane[k].clone().lerp(lane[k+1],i/10),d=lane[k+1].clone().sub(lane[k]);box(p.x,p.y,p.z,2.0,.24,.62,'stone',i%2?C.stone:C.trim,0,Math.atan2(d.x,d.z),0);}

  // Academy cloister and its courtyard
  const ax=22,az=17,ay=23.6;
  cyl(ax,19.8,az,11.2,7.6,'stone',C.stone);cyl(ax,23.65,az,11.4,.35,'stone',C.trim);
  box(ax,ay+3.4,az-7.4,14,6.8,4.2,'stone',0xe8dec7);
  B.add('roof','roof',ax,ay+6.8,az-7.4,14.6,2.3,4.8,0,0,0,C.copper);
  box(ax-6.0,ay+3.1,az,4.0,6.2,11,'stone',0xe4d9c0);
  B.add('roof','roof',ax-6.0,ay+6.2,az,4.6,2.1,11.6,0,0,0,C.terra);
  box(ax+6.0,ay+3.1,az,4.0,6.2,11,'stone',0xe8dec7);
  B.add('roof','roof',ax+6.0,ay+6.2,az,4.6,2.1,11.6,0,0,0,C.copper);
  box(ax,ay+.12,az,8.2,.24,8.2,'stone',C.grass);
  for(let i=0;i<5;i++) {
    const t=-3.6+i*1.8;
    for(const z of [az-4.2,az+4.2]) { cyl(ax+t,ay+1.55,z,.18,3.1,'stone',C.light); archFrame(1.8,3.0,.35,.24,'stoneSolid',V(ax+t-.9,ay+.15,z)); }
    for(const x of [ax-4.2,ax+4.2]) { cyl(x,ay+1.55,az+t,.18,3.1,'stone',C.light); archFrame(1.8,3.0,.35,.24,'stoneSolid',V(x,ay+.15,az+t-.9),V(0,Math.PI/2,0)); }
  }
  cyl(ax,ay+.45,az,1.0,.9,'stone',C.trim); cyl(ax,ay+.95,az,.78,.15,'water',0x82b9bd);
  for(const dx of [-.7,.7]) for(const dz of [-.7,.7]) cyl(ax+dx,ay+1.7,az+dz,.08,2.0,'wood',C.wood);
  B.add('roof','wood',ax,ay+2.7,az,1.9,.7,1.9,0,Math.PI/4,0,C.woodLight);
  cyl(ax,ay+.8,az+2.4,.16,1.6,'metal',C.gold); cyl(ax,ay+1.55,az+2.4,.65,.12,'metal',C.gold);
  rod(V(ax,ay+1.58,az+2.4),V(ax+.28,ay+2.35,az+2.15),.035,'metal',C.gold);
  addTree(ax-2.2,ay+.2,az+1.7,1.05,'olive');

  const clockFaceTexture=canvasTexture(256,(ctx,s)=>{
    ctx.clearRect(0,0,s,s); ctx.fillStyle='#ead9ad'; ctx.beginPath(); ctx.arc(s/2,s/2,s*.46,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle='#6f5936'; ctx.lineWidth=7; ctx.beginPath(); ctx.arc(s/2,s/2,s*.43,0,Math.PI*2); ctx.stroke();
    ctx.lineWidth=3; ctx.beginPath(); ctx.arc(s/2,s/2,s*.35,0,Math.PI*2); ctx.stroke();
    const nums=['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
    ctx.fillStyle='#4c422f'; ctx.font='bold 19px Georgia'; ctx.textAlign='center'; ctx.textAlign='center'; ctx.textBaseline='middle';
    for(let i=0;i<12;i++){const a=i/12*Math.PI*2-Math.PI/2;ctx.fillText(nums[i],s/2+Math.cos(a)*s*.29,s/2+Math.sin(a)*s*.29);}
    ctx.strokeStyle='#4c422f'; ctx.lineCap='round'; ctx.lineWidth=7; ctx.beginPath(); ctx.moveTo(s/2,s/2); ctx.lineTo(s/2-28,s/2-38); ctx.stroke();
    ctx.lineWidth=5; ctx.beginPath(); ctx.moveTo(s/2,s/2); ctx.lineTo(s/2+48,s/2+18); ctx.stroke(); ctx.beginPath(); ctx.arc(s/2,s/2,8,0,Math.PI*2); ctx.fill();
  });
  const clockMat=new THREE.MeshBasicMaterial({map:clockFaceTexture,transparent:true,side:THREE.DoubleSide});
  function clockFace(x,y,z,r,rot=0) { const m=new THREE.Mesh(new THREE.PlaneGeometry(r*2,r*2),clockMat); m.position.set(x,y,z); m.rotation.y=rot; scene.add(m); }
  function bellTower(x,z,baseY,s=1) {
    box(x,baseY+8*s,z,5.2*s,16*s,5.2*s,'stone',C.stone);
    for(const dx of [-2.35,2.35]) for(const dz of [-2.35,2.35]) box(x+dx*s,baseY+9*s,z+dz*s,.55*s,17*s,.55*s,'stone',C.trim);
    box(x,baseY+16.4*s,z,5.8*s,.6*s,5.8*s,'stone',C.light);
    box(x,baseY+16.75*s,z,4.9*s,.18*s,4.9*s,'stone',C.dark);
    for(const dx of [-2.1,2.1]) for(const dz of [-2.1,2.1]) box(x+dx*s,baseY+19.1*s,z+dz*s,.55*s,5.2*s,.55*s,'stone',C.light);
    archFrame(2.6*s,4.1*s,.35*s,.35*s,'stoneSolid',V(x-1.3*s,baseY+16.7*s,z+2.5*s));
    archFrame(2.6*s,4.1*s,.35*s,.35*s,'stoneSolid',V(x+1.3*s,baseY+16.7*s,z-2.5*s),V(0,Math.PI,0));
    archFrame(2.6*s,4.1*s,.35*s,.35*s,'stoneSolid',V(x+2.5*s,baseY+16.7*s,z+1.3*s),V(0,Math.PI/2,0));
    archFrame(2.6*s,4.1*s,.35*s,.35*s,'stoneSolid',V(x-2.5*s,baseY+16.7*s,z-1.3*s),V(0,-Math.PI/2,0));
    cyl(x,baseY+19.0*s,z,1.05*s,1.6*s,'metal',C.gold);
    sphere(x,baseY+17.9*s,z,.25*s,'metal',C.gold);
    box(x,baseY+22.0*s,z,5.7*s,.55*s,5.7*s,'stone',C.trim);
    cone(x,baseY+26.2*s,z,4.0*s,8.0*s,'roof',C.copper);
    sphere(x,baseY+30.4*s,z,.28*s,'metal',C.gold);
    clockFace(x,baseY+13.2*s,z+2.63*s,1.55*s,0);
    clockFace(x+2.63*s,baseY+13.2*s,z,1.55*s,Math.PI/2);
    clockFace(x,baseY+13.2*s,z-2.63*s,1.55*s,Math.PI);
    clockFace(x-2.63*s,baseY+13.2*s,z,1.55*s,-Math.PI/2);
  }
  bellTower(29,-15,15.8,.78);

  // A small aqueduct channel crossing the lower town
  box(-8,11.0,4,2.0,.35,54,'stone',C.trim);
  box(-8,11.22,4,1.35,.08,54,'water',0x82b9bd);
  for(const z of [-13,7,27]) {
    box(-8,11.55,z,3.6,.45,2.1,'stone',C.light);
    for(const x of [-9.5,-6.5]) cyl(x,11.0,z,.12,1.2,'stone',C.trim);
  }

  // Cathedral of the open sky
  const cy=23.6;
  box(0,cy+.65,-4,31,1.3,31,'stone',C.trim);
  box(0,cy+9.0,-5,23,17,25,'stone',C.light);
  box(-13.4,cy+6.0,-5,6.2,11,22,'stone',C.stone);
  box(13.4,cy+6.0,-5,6.2,11,22,'stone',C.stone);
  box(0,cy+10.2,7.7,27,19.4,2.3,'stone',C.stone);
  for(const x of [-11.5,-7.5,7.5,11.5]) box(x,cy+10.0,9.0,.75,18.5,.65,'stone',C.trim);
  for(const x of [-13.4,13.4]) for(let i=0;i<5;i++) box(x,cy+5.8,-15+i*5,.7,10.8,.7,'stone',C.trim);
  for(const x of [-13.4,13.4]) B.add('roof','roof',x,cy+11.5,-5,7.0,2.4,23,0,0,0,C.copper);

  // Drum, great dome and golden ribs
  cyl(0,cy+21.0,-6,9.5,7.0,'stone',C.light);
  cyl(0,cy+24.6,-6,10.0,.55,'stone',C.trim);
  for(let i=0;i<20;i++) {
    const a=i/20*Math.PI*2,x=Math.sin(a)*9.55,z=-6+Math.cos(a)*9.55;
    box(x,cy+21.2,z,.95,2.9,.18,'stone',C.trim,0,a,0);
    box(x+Math.sin(a)*.1,cy+21.2,z+Math.cos(a)*.1,.62,2.35,.12,'stone',0x46666b,0,a,0);
  }
  const domeR=10.2,domeY=cy+24.9;
  addStatic(new THREE.SphereGeometry(domeR,36,18,0,Math.PI*2,0,Math.PI/2),'copperSolid',V(0,domeY,-6),V(),V(1,.78,1));
  cyl(0,domeY,-6,10.35,.38,'metal',C.gold);
  for(let i=0;i<16;i++) {
    const a=i/16*Math.PI*2,pts=[];
    for(let j=0;j<=12;j++){const p=j/12*Math.PI/2,r=Math.cos(p)*domeR;pts.push(V(Math.sin(a)*r,domeY+Math.sin(p)*domeR*.78,-6+Math.cos(a)*r));}
    addStatic(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),16,.09,5,false),'goldSolid');
  }
  sphere(0,domeY+domeR*.78,-6,.55,'metal',C.gold);

  // Four satellite domes
  for (const x of [-10,10]) for (const z of [-15,3]) {
    cyl(x,cy+17.8,z,3.7,4.2,'stone',C.light); cyl(x,cy+20.0,z,3.95,.35,'stone',C.trim);
    for(let i=0;i<8;i++){const a=i/8*Math.PI*2;box(x+Math.sin(a)*3.72,cy+18.0,z+Math.cos(a)*3.72,.48,1.7,.12,'stone',0x46666b,0,a,0);}
    addStatic(new THREE.SphereGeometry(4.15,20,12,0,Math.PI*2,0,Math.PI/2),'copperSolid',V(x,cy+20.2,z),V(),V(1,.82,1));
    cyl(x,cy+24.0,z,.42,1.8,'metal',C.gold); cone(x,cy+25.5,z,.7,1.4,'roof',C.copper);
  }

  // Portico, rose window and the half-open doors
  archInset(8.2,12.8,'dark',V(0,cy+.2,14.25));
  archFrame(10.2,15.1,1.0,.9,'stoneSolid',V(0,cy,12.7));
  archFrame(8.9,13.8,.8,.62,'stoneSolid',V(0,cy,13.7));
  archFrame(7.8,12.6,.6,.45,'stoneSolid',V(0,cy,14.5));
  for(const x of [-5.6,5.6]) { cyl(x,cy+4.0,14.1,.55,8.0,'stone',C.light); box(x,cy+.35,14.1,1.5,.7,1.5,'stone',C.trim); addStatue(x,cy+8.1,14.1,.72,0,1); }
  const warmDoor=new THREE.Mesh(new THREE.PlaneGeometry(6.6,10.7),new THREE.MeshBasicMaterial({color:0xffc77d,transparent:true,opacity:.92}));
  warmDoor.position.set(0,cy+5.6,14.05); scene.add(warmDoor);
  box(-2.0,cy+5.0,14.5,3.8,9.7,.35,'wood',0x5c3d2b,0,-.38,0);
  box(2.0,cy+5.0,14.5,3.8,9.7,.35,'wood',0x5c3d2b,0,.38,0);
  const roseGlass=new THREE.Mesh(new THREE.CircleGeometry(3.25,32),new THREE.MeshStandardMaterial({color:0x668f98,emissive:0x2d5964,emissiveIntensity:.45,roughness:.25,metalness:.2}));
  roseGlass.position.set(0,cy+15.3,9.22); scene.add(roseGlass);
  torus(0,cy+15.3,9.35,3.35,'metal',C.gold,0,0,0,1);
  torus(0,cy+15.3,9.38,2.35,'metal',C.gold,0,0,0,1);
  torus(0,cy+15.3,9.41,1.15,'metal',C.gold,0,0,0,1);
  for(let i=0;i<12;i++){const a=i/12*Math.PI*2;rod(V(0,cy+15.3,9.42),V(Math.sin(a)*3.15,cy+15.3+Math.cos(a)*3.15,9.42),.07,'metal',C.gold);}

  // Twin bell towers of the cathedral
  function cathedralTower(x) {
    box(x,cy+10.0,6.5,6.2,20,6.2,'stone',C.stone);
    for(const dx of [-2.8,2.8]) for(const dz of [-2.8,2.8]) box(x+dx,cy+10.3,6.5+dz,.55,20.6,.55,'stone',C.trim);
    box(x,cy+20.2,6.5,6.8,.6,6.8,'stone',C.light);
    box(x,cy+20.55,6.5,5.8,.18,5.8,'stone',C.dark);
    for(const dx of [-2.45,2.45]) for(const dz of [-2.45,2.45]) box(x+dx,cy+23.3,6.5+dz,.5,5.8,.5,'stone',C.light);
    archFrame(3.2,4.6,.4,.42,'stoneSolid',V(x-1.6,cy+20.6,9.45));
    archFrame(3.2,4.6,.4,.42,'stoneSolid',V(x+1.6,cy+20.6,3.55),V(0,Math.PI,0));
    archFrame(3.2,4.6,.4,.42,'stoneSolid',V(x+3.1,cy+20.6,8.1),V(0,Math.PI/2,0));
    archFrame(3.2,4.6,.4,.42,'stoneSolid',V(x-3.1,cy+20.6,4.9),V(0,-Math.PI/2,0));
    cyl(x,cy+23.0,6.5,1.0,1.7,'metal',C.gold); sphere(x,cy+21.9,6.5,.23,'metal',C.gold);
    box(x,cy+26.3,6.5,6.5,.55,6.5,'stone',C.trim);
    cone(x,cy+31.2,6.5,4.45,9.4,'roof',C.copper);
    for(let i=0;i<4;i++) cone(x+Math.sin(i*Math.PI/2)*3.7,cy+27.2,6.5+Math.cos(i*Math.PI/2)*3.7,.55,2.3,'roof',C.copper);
    sphere(x,cy+36.1,6.5,.3,'metal',C.gold); cyl(x,cy+37.3,6.5,.07,2.0,'metal',C.gold);
    clockFace(x,cy+16.6,9.63,1.45,0); clockFace(x+3.13,cy+16.6,6.5,1.45,Math.PI/2);
    clockFace(x,cy+16.6,3.37,1.45,Math.PI); clockFace(x-3.13,cy+16.6,6.5,1.45,-Math.PI/2);
  }
  cathedralTower(-13.2); cathedralTower(13.2);

  // Flying buttresses
  for(const side of [-1,1]) for(let i=0;i<4;i++) {
    const z=-16+i*6.2,x=side*17.0;
    box(x,cy+7.0,z,1.5,13.2,1.5,'stone',C.trim);
    cone(x,cy+15.0,z,1.15,3.2,'roof',C.copper);
    const curve=new THREE.QuadraticBezierCurve3(V(x,cy+13.2,z),V(side*15.3,cy+16.0,z),V(side*11.7,cy+14.0,z));
    addStatic(new THREE.TubeGeometry(curve,10,.42,6,false),'stoneSolid');
  }

  // Slender spire and floating crystal
  cyl(0,cy+32.0,-6,2.2,8.0,'stone',C.light);
  cyl(0,cy+36.4,-6,2.55,.5,'stone',C.trim);
  cyl(0,cy+39.0,-6,1.65,4.8,'stone',C.light);
  cyl(0,cy+41.7,-6,1.95,.4,'metal',C.gold);
  cyl(0,cy+44.1,-6,1.15,4.4,'stone',C.light);
  cyl(0,cy+46.6,-6,1.5,.35,'metal',C.gold);
  cone(0,cy+49.3,-6,1.45,4.8,'roof',C.copper);
  for(let i=0;i<4;i++){const a=i*Math.PI/2;box(Math.sin(a)*1.68,cy+39.0,-6+Math.cos(a)*1.68,.5,2.2,.15,'stone',0x46666b,0,a,0);}
  const crystalY=cy+54.2;
  const crystalGroup=new THREE.Group(); crystalGroup.position.set(0,crystalY,-6); scene.add(crystalGroup);
  const crystalSphere=new THREE.Mesh(new THREE.SphereGeometry(3.15,32,24),new THREE.MeshPhysicalMaterial({color:0xc9f2f5,emissive:0x5ab7cf,emissiveIntensity:.55,roughness:.08,metalness:.08,transparent:true,opacity:.82,clearcoat:1,clearcoatRoughness:.05}));
  crystalGroup.add(crystalSphere);
  const crystalCore=new THREE.Mesh(new THREE.SphereGeometry(1.25,20,14),new THREE.MeshBasicMaterial({color:0xd9fbff})); crystalGroup.add(crystalCore);
  const crystalGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture,color:0x9fe8f5,transparent:true,opacity:.72,blending:THREE.AdditiveBlending,depthWrite:false})); crystalGlow.scale.set(17,17,1); crystalGroup.add(crystalGlow);
  const crystalRings=[];
  const chainLinkGeometry=new THREE.TorusGeometry(.34,.065,5,10);
  for(let i=0;i<3;i++) {
    const radius=5.0+i*.62;
    const ring=new THREE.Mesh(new THREE.TorusGeometry(radius,.105,7,72),new THREE.MeshStandardMaterial({color:C.goldLight,metalness:.8,roughness:.24,emissive:0x6d4b18,emissiveIntensity:.22}));
    ring.rotation.set(i*.9+.35,i*.7,.4+i*.8);
    const count=Math.round(radius*Math.PI*2/.62),links=new THREE.InstancedMesh(chainLinkGeometry,ring.material,count),dummy=new THREE.Object3D();
    for(let j=0;j<count;j++){const a=j/count*Math.PI*2;dummy.position.set(Math.cos(a)*radius,Math.sin(a)*radius,0);dummy.rotation.set(0,j%2?Math.PI/2:0,a);dummy.scale.set(1.22,.74,1);dummy.updateMatrix();links.setMatrixAt(j,dummy.matrix);}
    links.instanceMatrix.needsUpdate=true;links.castShadow=true;links.computeBoundingSphere();ring.add(links);crystalGroup.add(ring);crystalRings.push(ring);
  }

  // Water system: reservoir, cascades, channel and cloudfalls
  cyl(0,24.2,-24,6.3,2.1,'stone',C.trim); cyl(0,25.35,-24,5.7,.18,'water',0x82b9bd);
  for(let i=0;i<18;i++){const a=i/18*Math.PI*2;box(Math.sin(a)*6.1,25.7,-24+Math.cos(a)*6.1,.28,1.1,.28,'stone',C.light);}
  box(0,24.7,-29,3.2,.4,9,'water',0x82b9bd);
  box(-1.9,24.5,-29,.45,1.1,9,'stone',C.trim); box(1.9,24.5,-29,.45,1.1,9,'stone',C.trim);

  const fallMaterials=[];
  const mistPuffs=[];
  function waterfall(x,z,top,bottom,width,angle=0,seed=1) {
    const h=top-bottom,g=new THREE.PlaneGeometry(width,h,8,24);
    const material=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,side:THREE.DoubleSide,
      uniforms:{uTime:{value:0},uSeed:{value:seed},uTop:{value:top},uBottom:{value:bottom}},
      vertexShader:`varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader:`
        varying vec2 vUv; uniform float uTime; uniform float uSeed;
        float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        void main(){
          float streak=sin(vUv.x*38.0+sin(vUv.y*9.0+uTime*2.0+uSeed)*2.0)*.5+.5;
          float fine=sin(vUv.x*91.0-vUv.y*17.0+uTime*5.0)*.5+.5;
          float flow=.55+.25*streak+.2*fine;
          float edge=smoothstep(0.0,.14,vUv.x)*smoothstep(0.0,.14,1.0-vUv.x);
          float foam=smoothstep(.68,1.0,vUv.y)*(.55+.45*sin(vUv.x*30.0+uTime*3.0));
          vec3 col=mix(vec3(.43,.72,.78),vec3(.95,.99,1.0),flow*.65+foam*.35);
          float a=edge*(.38+flow*.34+foam*.18);
          gl_FragColor=vec4(col,a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });
    const mesh=new THREE.Mesh(g,material); mesh.position.set(x,(top+bottom)/2,z); mesh.rotation.y=angle; mesh.renderOrder=4; scene.add(mesh); fallMaterials.push(material);
    for(let i=0;i<4;i++) {
      const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:cloudTexture,color:0xe7f3f2,transparent:true,opacity:.34,depthWrite:false}));
      sprite.position.set(x+range(-width,width),bottom+range(0,3),z+range(-2,2)); sprite.scale.set(range(8,15),range(5,9),1); sprite.userData={baseX:sprite.position.x,baseY:sprite.position.y,baseZ:sprite.position.z,phase:random()*Math.PI*2,sx:sprite.scale.x,sy:sprite.scale.y}; scene.add(sprite);mistPuffs.push(sprite);
    }
    return mesh;
  }
  waterfall(0,-30.2,25.0,16.1,3.5,Math.PI,2);
  waterfall(0,-33.2,16.0,11.2,3.1,Math.PI,4);
  waterfall(0,-39.5,11.0,-31,5.2,Math.PI,7);
  waterfall(38.7,10,11.0,-31,5.0,Math.PI/2,11);
  waterfall(-36.8,18,11.0,-29,4.2,-Math.PI/2,13);
  waterfall(20,36.5,11.0,-27,3.2,0,17);
  box(29,15.9,-4,2.0,.28,23,'water',0x82b9bd);
  box(29,15.5,-4,.4,.9,23,'stone',C.trim); box(30.4,15.5,-4,.4,.9,23,'stone',C.trim);
  waterfall(29,-15.7,16.0,11.1,2.0,Math.PI,19);
  box(29,11.0,-21,2.0,.25,12,'water',0x82b9bd);
  for(let i=0;i<3;i++) {
    const rainbow=new THREE.Mesh(new THREE.TorusGeometry(8+i*.55,.13,5,48,Math.PI),new THREE.MeshBasicMaterial({color:[0xd98576,0xe3c479,0x8db8c5][i],transparent:true,opacity:.22,depthWrite:false,blending:THREE.AdditiveBlending}));
    rainbow.position.set(34,-21,18); rainbow.rotation.y=.7; scene.add(rainbow);
  }

  // Structural bridges
  function archWallGeometry(span,rise,depth,wallExtra=.85) {
    const r=span/2,wallH=rise+wallExtra,shape=new THREE.Shape();
    shape.moveTo(-r,0); shape.lineTo(-r,wallH); shape.lineTo(r,wallH); shape.lineTo(r,0); shape.lineTo(r,0);
    for(let i=0;i<=20;i++){const a=i/20*Math.PI;shape.lineTo(Math.cos(a)*r,Math.sin(a)*rise);}
    shape.lineTo(-r,0); shape.closePath();
    const g=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:8}); g.translate(0,0,-depth/2); return g;
  }
  function bridgeBasis(a,b) {
    const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz),ry=Math.atan2(-dz,dx);
    return {len,ry,dir:V(dx/len,0,dz/len)};
  }
  function bridgeRailing(a,b,width,yOffset=.8,spacing=2.4,ruined=false) {
    const {len,ry,dir}=bridgeBasis(a,b),n=Math.floor(len/spacing);
    for(let i=0;i<=n;i++) {
      if(ruined && i%5===2) continue;
      const p=a.clone().lerp(b,i/n); const side=V(-dir.z,0,dir.x).multiplyScalar(width/2);
      for(const s of [-1,1]) cyl(p.x+side.x*s,p.y+yOffset,p.z+side.z*s,.07,yOffset*2,'metal',C.dark);
    }
    for(const s of [-1,1]) {
      const offset=V(-dir.z,0,dir.x).multiplyScalar(width/2*s);
      const p=a.clone().add(offset),q=b.clone().add(offset); p.y+=yOffset*1.75;q.y+=yOffset*1.75;
      if(!ruined) rod(p,q,.055,'metal',C.dark);
    }
  }
  function multiArchBridge(a,b,width=4.2,spans=5,style='stone',lamps=true) {
    const {len,ry}=bridgeBasis(a,b),span=len/spans;
    for(let i=0;i<spans;i++) {
      const p=a.clone().lerp(b,i/spans),q=a.clone().lerp(b,(i+1)/spans),mid=p.clone().lerp(q,.5);
      box(mid.x,mid.y,mid.z,span+.08,.72,width,'stone',i%2?C.stone:C.light,0,ry,0);
      const deckY=mid.y,rise=Math.min(style==='road'?3.0:4.3,span*.39),spring=deckY-rise-.72;
      addStatic(archWallGeometry(span*.91,rise,width*.92),'stoneSolid',V(mid.x,spring,mid.z),V(0,ry,0));
      if(i>0) {
        const pierH=style==='high'?range(9,15):range(5,9);
        box(p.x,spring-pierH/2,p.z,1.45,pierH,width*.78,'stone',C.trim,0,ry,0);
        if(style==='high') cone(p.x,spring-pierH-2.0,p.z,1.25,4.0,'stone',C.oldStone,0,ry,Math.PI);
      }
      if(lamps && i%2===0) { const lp=a.clone().lerp(b,(i+.5)/spans); addLamp(lp.x,lp.y+.36,lp.z,.72); }
      if(style==='high' && spans>=4 && (i===1||i===spans-2)) {
        cyl(mid.x,mid.y+.12,mid.z,2.75,.42,'stone',C.light);
        for(let k=0;k<12;k++){const aa=k/12*Math.PI*2;cyl(mid.x+Math.sin(aa)*2.55,mid.y+.82,mid.z+Math.cos(aa)*2.55,.055,1.25,'metal',C.dark);}
        torus(mid.x,mid.y+1.43,mid.z,2.55,'metal',C.dark,Math.PI/2,0,0,.04);
      }
    }
    bridgeRailing(a,b,width,.72,2.6,style==='ruined');
  }
  function singleArchBridge(a,b,width=3.8) {
    const {len,ry,dir}=bridgeBasis(a,b),mid=a.clone().lerp(b,.5),rise=Math.min(9.5,len*.23),spring=Math.min(a.y,b.y)-rise-.75;
    for(let i=0;i<24;i++){const p=a.clone().lerp(b,i/24),q=a.clone().lerp(b,(i+1)/24),m=p.clone().lerp(q,.5);box(m.x,m.y,m.z,len/24+.05,.65,width,'stone',i%3?C.stone:C.light,0,ry,0);}
    addStatic(archWallGeometry(len*.94,rise,width*.95),'stoneSolid',V(mid.x,spring,mid.z),V(0,ry,0));
    const side=V(-dir.z,0,dir.x),r=len*.47;
    for(let i=1;i<22;i++){const aa=i/22*Math.PI;for(const s of [-1,1]){const off=side.clone().multiplyScalar(s*width*.48);const p0=mid.clone().add(off).addScaledVector(dir,Math.cos(aa)*r),p1=mid.clone().add(off).addScaledVector(dir,Math.cos(aa)*(r+.72));p0.y=spring+Math.sin(aa)*rise;p1.y=spring+Math.sin(aa)*(rise+.72);rod(p0,p1,.035,'stone',C.oldStone);}}
    for(const p of [a,b]) { box(p.x,spring-3.2,p.z,2.4,6.4,width+1,'stone',C.trim,0,ry,0); }
    bridgeRailing(a,b,width,.65,2.4);
  }
  function suspensionBridge(a,b,width=3.6) {
    const {len,ry,dir}=bridgeBasis(a,b),n=Math.ceil(len/1.15),side=V(-dir.z,0,dir.x).multiplyScalar(width/2);
    const towerA=a.clone().lerp(b,.18),towerB=a.clone().lerp(b,.82),towerH=9.5;
    for(const p of [towerA,towerB]) {
      for(const s of [-1,1]) {const q=p.clone().addScaledVector(side,s);box(q.x,p.y+towerH/2,q.z,1.25,towerH,1.25,'stone',C.stone,0,ry,0);cone(q.x,p.y+towerH+1.2,q.z,.95,2.4,'roof',C.copper);}
      box(p.x,p.y+towerH-.6,p.z,width+1.6,.8,1.2,'stone',C.trim,0,ry,0);
    }
    for(let i=0;i<n;i++) {
      const t=i/n,p=a.clone().lerp(b,t); const sag=Math.sin(t*Math.PI)*2.1; p.y-=sag;
      box(p.x,p.y,p.z,len/n+.08,.22,width,'wood',i%3?C.wood:C.woodLight,0,ry,0);
      if(i%2===0) for(const s of [-1,1]) {const q=p.clone().addScaledVector(side,s);rod(q,V(q.x,q.y+1.15,q.z),.035,'wood',C.wood);}
    }
    for(const s of [-1,1]) {
      const off=side.clone().multiplyScalar(s),pts=[];
      for(let i=0;i<=40;i++){const t=i/40,p=a.clone().lerp(b,t).add(off);p.y+=towerH-Math.sin(t*Math.PI)*5.2;pts.push(p);}
      addStatic(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),48,.09,5,false),'metal');
      const rail=[];
      for(let i=0;i<=30;i++){const t=i/30,p=a.clone().lerp(b,t).add(off);p.y+=1.1-Math.sin(t*Math.PI)*2.1;rail.push(p);}
      addStatic(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rail),36,.035,4,false),'woodSolid');
    }
    for(let i=1;i<18;i++) {
      const t=i/18,p=a.clone().lerp(b,t); const topY=p.y+towerH-Math.sin(t*Math.PI)*5.2,deckY=p.y-Math.sin(t*Math.PI)*2.1;
      for(const s of [-1,1]) {const q=p.clone().addScaledVector(side,s);rod(V(q.x,deckY,q.z),V(q.x,topY,q.z),.028,'metal',C.dark);}
    }
    for(let i=1;i<17;i++) for(const s of [-1,1]) {
      const t0=i/18,t1=(i+1)/18,p0=a.clone().lerp(b,t0).addScaledVector(side,s),p1=a.clone().lerp(b,t1).addScaledVector(side,s);
      const low0=V(p0.x,p0.y-Math.sin(t0*Math.PI)*2.1+1.1,p0.z),low1=V(p1.x,p1.y-Math.sin(t1*Math.PI)*2.1+1.1,p1.z);
      const high0=V(p0.x,p0.y+towerH-Math.sin(t0*Math.PI)*5.2,p0.z),high1=V(p1.x,p1.y+towerH-Math.sin(t1*Math.PI)*5.2,p1.z);
      rod(low0,high1,.014,'wood',C.woodLight);rod(low1,high0,.014,'wood',C.woodLight);
    }
  }
  function brokenBridge(a,b,width=4.0) {
    const {len,ry}=bridgeBasis(a,b),gapStart=.43,gapEnd=.59;
    for(const [t0,t1] of [[0,gapStart],[gapEnd,1]]) {
      const p=a.clone().lerp(b,t0),q=a.clone().lerp(b,t1),spans=Math.max(1,Math.round((t1-t0)*5));
      multiArchBridge(p,q,width,spans,'ruined',false);
    }
    const p=a.clone().lerp(b,gapStart),q=a.clone().lerp(b,gapEnd);
    for(let i=0;i<5;i++) {
      const m=p.clone().lerp(q,(i+.5)/5);m.y-=Math.sin((i+.5)/5*Math.PI)*1.2;
      box(m.x,m.y,m.z,len*(gapEnd-gapStart)/5*.96,.18,width*.82,'wood',C.woodLight,0,ry,range(-.04,.04));
    }
    for(const s of [-1,1]) {
      const off=V(-Math.sin(ry),0,-Math.cos(ry)).multiplyScalar(width*.42*s);
      const curve=new THREE.QuadraticBezierCurve3(p.clone().add(off).add(V(0,1.1,0)),p.clone().lerp(q,.5).add(off).add(V(0,.1,0)),q.clone().add(off).add(V(0,1.1,0)));
      addStatic(new THREE.TubeGeometry(curve,16,.045,4,false),'woodSolid');
    }
    for(let i=0;i<7;i++){const m=p.clone().lerp(q,random());m.y-=range(3,10);ico(m.x,m.y,m.z,range(.4,1.0),'stone',C.oldStone,1,1.3,.8);}
  }
  function aqueductBridge(a,b,width=3.1) {
    const {len,ry}=bridgeBasis(a,b),spans=Math.round(len/7.2),span=len/spans;
    for(let i=0;i<spans;i++) {
      const p=a.clone().lerp(b,i/spans),q=a.clone().lerp(b,(i+1)/spans),m=p.clone().lerp(q,.5);
      box(m.x,m.y,m.z,span+.1,.65,width,'stone',C.stone,0,ry,0);
      box(m.x,m.y+.48,m.z,span+.1,.55,.35,'stone',C.trim,0,ry,0);
      box(m.x,m.y+.81,m.z,span+.05,.08,width*.62,'water',0x82b9bd,0,ry,0);
      const rise=Math.min(3.7,span*.45),spring=m.y-rise-.65;
      addStatic(archWallGeometry(span*.9,rise,width*.82),'stoneSolid',V(m.x,spring,m.z),V(0,ry,0));
      if(i>0) box(p.x,spring-3.5,p.z,1.25,7,width*.72,'stone',C.trim,0,ry,0);
      if(i%3===1) {const lp=a.clone().lerp(b,(i+.5)/spans);box(lp.x,lp.y+.2,lp.z,2.4,.3,width+1.2,'stone',C.light,0,ry,0);}
    }
  }

  // Six satellite islands
  const flagData=[];
  function flag(x,y,z,rot=0,s=1,color=C.terra) { flagData.push({x,y,z,rot,s,color}); }
  function satelliteBase(cfg) {
    makeRock(cfg.x,cfg.z,cfg.top,cfg.r,cfg.depth,cfg.seed,34);
    cyl(cfg.x,cfg.top+.15,cfg.z,cfg.r*.91,1.1,'stone',C.grass);
    cyl(cfg.x,cfg.top+.65,cfg.z,cfg.r*.93,.28,'stone',C.oldStone);
    addCrystal(cfg.x,cfg.top-cfg.depth+1.5,cfg.z,.55,5,true);
    for(let i=0;i<7;i++){const a=random()*Math.PI*2;addVine(cfg.x+Math.sin(a)*cfg.r*.88,cfg.top-range(0,5),cfg.z+Math.cos(a)*cfg.r*.88,range(3,7),cfg.seed+i);}
  }
  const islands={
    harbor:{x:-90,z:60,top:11,r:18,depth:27,seed:101},
    monastery:{x:-82,z:-48,top:8,r:16,depth:25,seed:202},
    waterwheel:{x:0,z:-103,top:28,r:15,depth:24,seed:303},
    bell:{x:80,z:-53,top:11,r:14,depth:23,seed:404},
    ruins:{x:100,z:2,top:5,r:15,depth:22,seed:505},
    lighthouse:{x:104,z:74,top:0,r:13,depth:20,seed:606}
  };
  for(const cfg of Object.values(islands)) satelliteBase(cfg);

  function mainConnection(cfg) {
    const c=V(cfg.x,0,cfg.z).normalize();
    return {a:V(c.x*44,13.6,c.z*44),b:V(cfg.x-c.x*cfg.r*.88,cfg.top+1.25,cfg.z-c.z*cfg.r*.88)};
  }
  let link=mainConnection(islands.harbor); multiArchBridge(link.a,link.b,4.5,5,'high',true);
  link=mainConnection(islands.monastery); singleArchBridge(link.a,link.b,3.8);
  link=mainConnection(islands.bell); suspensionBridge(link.a,link.b,3.6);
  link=mainConnection(islands.ruins); brokenBridge(link.a,link.b,4.0);
  aqueductBridge(V(0,31.8,-90),V(0,25.7,-29),3.2);

  // Harbor island: warehouse, dock, mooring tower, crane and airship
  {
    const c=islands.harbor,b=c.top+.75;
    box(c.x+2,b+3.1,c.z-4,10.5,6.2,7.2,'stone',0xdccfb3);
    B.add('roof','roof',c.x+2,b+6.2,c.z-4,11.2,2.4,7.9,0,0,0,C.copper);
    box(c.x+2,b+2.0,c.z-.32,3.2,4.0,.25,'wood',C.wood);
    for(let i=0;i<4;i++) box(c.x-1.8+i*2.2,b+4.4,c.z-.18,.8,1.1,.12,'stone',0x40585a);
    for(let i=0;i<8;i++) box(c.x-5+i*1.9,b+.65,c.z+5.2,1.4,1.1,1.2,'wood',i%2?C.wood:C.woodLight);
    cyl(c.x-5,b+1.4,c.z+5.8,.65,1.4,'wood',C.woodLight); cyl(c.x+6,b+1.1,c.z+4.5,.55,1.1,'wood',C.wood);
    const outward=V(c.x,0,c.z).normalize(),side=V(-outward.z,0,outward.x);
    const dockStart=V(c.x,b,c.z).addScaledVector(outward,c.r*.62),dockEnd=dockStart.clone().addScaledVector(outward,19);
    for(let i=0;i<20;i++) {
      const p=dockStart.clone().lerp(dockEnd,i/19);box(p.x,p.y,p.z,2.9,.24,1.05,'wood',i%3?C.woodLight:C.wood,0,Math.atan2(outward.x,outward.z),0);
      if(i%4===0) for(const s of [-1,1]) {const q=p.clone().addScaledVector(side,s*1.35);cyl(q.x,b-2.0,q.z,.16,4.2,'wood',C.wood);}
    }
    for(let i=0;i<6;i++){const p=dockStart.clone().lerp(dockEnd,.2+i*.13).addScaledVector(side,1.5);cyl(p.x,b+.55,p.z,.1,1.1,'metal',C.dark);flag(p.x,b+1.2,p.z,Math.atan2(outward.x,outward.z),.75,[C.terra,C.gold,C.copper,C.linen][i%4]);}
    for(let i=0;i<5;i++){const p=dockStart.clone().lerp(dockEnd,.14+i*.17).addScaledVector(side,-1.05);cyl(p.x,b+.42,p.z,.13,.84,'metal',C.dark);cyl(p.x,b+.86,p.z,.2,.12,'metal',C.gold);torus(p.x+side.x*.35,b+.18,p.z+side.z*.35,.34,'wood',C.woodLight,Math.PI/2,0,0,2.4);}
    const tx=c.x+7,tz=c.z+1;
    cyl(tx,b+7.5,tz,1.65,15,'stone',C.stone);cyl(tx,b+15.2,tz,2.0,.5,'stone',C.trim);cone(tx,b+17.0,tz,2.3,3.2,'roof',C.copper);
    torus(tx,b+18.9,tz,1.15,'metal',C.gold,0,0,0,1);
    const crane=new THREE.Group();crane.position.set(dockEnd.x,b+.2,dockEnd.z);crane.rotation.y=Math.atan2(outward.x,outward.z);scene.add(crane);
    const craneWood=new THREE.MeshStandardMaterial({color:C.wood,map:woodTexture,roughness:.9});
    const craneMesh=(g,pos,scale)=>{const m=new THREE.Mesh(g,craneWood);m.position.copy(pos);m.scale.copy(scale);m.castShadow=true;crane.add(m);return m;};
    craneMesh(new THREE.BoxGeometry(1,1,1),V(0,3.2,0),V(.8,6.4,.8));
    const boom=craneMesh(new THREE.BoxGeometry(1,1,1),V(2.6,6.2,0),V(7.2,.42,.42));boom.rotation.z=.22;
    craneMesh(new THREE.BoxGeometry(1,1,1),V(-1.4,5.8,0),V(3.2,.35,.35));
    const craneCable=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,1,5),new THREE.MeshBasicMaterial({color:0x3b352b}));crane.add(craneCable);
    const craneCrate=new THREE.Mesh(new THREE.BoxGeometry(1.7,1.5,1.5),new THREE.MeshStandardMaterial({color:C.woodLight,map:woodTexture,roughness:.9}));craneCrate.castShadow=true;crane.add(craneCrate);
    var craneAnim={group:crane,cable:craneCable,crate:craneCrate,baseY:b};

    const airship=new THREE.Group();airship.position.set(c.x-17,b+15,c.z+12);scene.add(airship);
    const envelopeMat=new THREE.MeshStandardMaterial({color:0xded2b4,roughness:.72,metalness:.05});
    const envelope=new THREE.Mesh(new THREE.SphereGeometry(1,28,16),envelopeMat);envelope.scale.set(12,4.1,4.1);envelope.castShadow=true;airship.add(envelope);
    const ribMat=new THREE.MeshStandardMaterial({color:0x78684d,roughness:.6,metalness:.25});
    for(let i=0;i<9;i++){const x=-9+i*2.25,r=Math.sqrt(Math.max(.05,1-(x/12.2)**2))*4.12;const rib=new THREE.Mesh(new THREE.TorusGeometry(r,.075,5,24),ribMat);rib.rotation.y=Math.PI/2;rib.position.x=x;airship.add(rib);}
    for(let i=0;i<6;i++){const patch=new THREE.Mesh(new THREE.CircleGeometry(range(.35,.7),7),new THREE.MeshStandardMaterial({color:i%2?0xb37a5d:0xc6b58e,side:THREE.DoubleSide,roughness:.9}));patch.position.set(range(-8,8),range(-2,2),3.85);patch.rotation.x=range(-.4,.4);airship.add(patch);}
    const gondola=new THREE.Mesh(new THREE.BoxGeometry(6.2,1.6,2.1),new THREE.MeshStandardMaterial({color:C.wood,map:woodTexture,roughness:.85}));gondola.position.y=-4.7;gondola.castShadow=true;airship.add(gondola);
    for(let i=0;i<5;i++){const w=new THREE.Mesh(new THREE.BoxGeometry(.65,.55,.08),new THREE.MeshStandardMaterial({color:0x8fc1c4,emissive:0x30545a,emissiveIntensity:.3}));w.position.set(-2+i*1.0,-4.65,1.1);airship.add(w);}
    for(const x of [-2.3,2.3]){const stay=new THREE.Mesh(new THREE.CylinderGeometry(.045,.045,1.4,5),ribMat);stay.position.set(x,-3.3,0);airship.add(stay);}
    const prop=new THREE.Group();prop.position.set(3.5,-4.7,0);airship.add(prop);
    for(let i=0;i<3;i++){const blade=new THREE.Mesh(new THREE.BoxGeometry(2.6,.14,.32),ribMat);blade.rotation.x=i*Math.PI/3;prop.add(blade);}
    for(const s of [-1,1]){const fin=new THREE.Mesh(new THREE.BoxGeometry(2.8,2.6,.18),new THREE.MeshStandardMaterial({color:C.copper,roughness:.6}));fin.position.set(-10.3,0,s*2.2);fin.rotation.z=s*.18;airship.add(fin);}
    const mooringCurve=new THREE.CatmullRomCurve3([V(tx,b+18.9,tz),V(c.x-10,b+17,c.z+8),V(c.x-14,b+14,c.z+11)]);
    const mooring=new THREE.Mesh(new THREE.TubeGeometry(mooringCurve,16,.045,4,false),new THREE.MeshBasicMaterial({color:0x5b503e}));mooring.visible=false;scene.add(mooring);
    const mooringGeometry=new THREE.BufferGeometry().setFromPoints(Array.from({length:17},()=>V()));
    const mooringLine=new THREE.Line(mooringGeometry,new THREE.LineBasicMaterial({color:0x5b503e,transparent:true,opacity:.9}));mooringLine.frustumCulled=false;scene.add(mooringLine);
    var airshipAnim={group:airship,prop,mooring,mooringLine,towerPoint:V(tx,b+18.9,tz)};
  }

  // Bell tower island
  {
    const c=islands.bell,b=c.top+.75;bellTower(c.x,c.z,b,.86);
    box(c.x-4,b+2.0,c.z+5,5.5,4.0,3.2,'stone',C.stone);archInset(2.4,3.4,'dark',V(c.x-4,b+.1,c.z+6.65));
    for(const x of [-6.5,6.3]) addTree(c.x+x,b,c.z-3,.8,'cypress');
    flag(c.x,b+28,c.z,0,1,C.gold);
  }

  // Monastery island, cloister and terraced vineyard
  {
    const c=islands.monastery,b=c.top+.75;
    box(c.x-4,b+3.0,c.z-1,7.0,6.0,10.0,'stone',C.light);B.add('roof','roof',c.x-4,b+6,c.z-1,7.6,2.5,10.6,0,0,0,C.copper);
    cyl(c.x-4,b+8.2,c.z-1,2.4,3.0,'stone',C.light);addStatic(new THREE.SphereGeometry(2.7,18,10,0,Math.PI*2,0,Math.PI/2),'copperSolid',V(c.x-4,b+9.7,c.z-1),V(),V(1,.8,1));
    archInset(2.4,4.1,'dark',V(c.x-4,b+.1,c.z+4.05));
    box(c.x+4.5,b+2.3,c.z-2,6.5,4.6,6.5,'stone',C.stone);B.add('roof','roof',c.x+4.5,b+4.6,c.z-2,7.1,1.9,7.1,0,0,0,C.terra);
    box(c.x+4.5,b+.15,c.z+2.8,5.8,.3,4.2,'stone',C.grass);
    for(let i=0;i<4;i++){const x=c.x+2.2+i*1.5;for(const z of [c.z+1.2,c.z+4.4]){cyl(x,b+1.4,z,.12,2.8,'stone',C.light);archFrame(1.5,2.7,.25,.2,'stoneSolid',V(x-.75,b+.1,z));}}
    cyl(c.x+4.5,b+.65,c.z+2.8,.75,1.1,'stone',C.trim);cyl(c.x+4.5,b+1.22,c.z+2.8,.58,.08,'water',0x82b9bd);
    for(let row=0;row<4;row++) {
      const z=c.z+7+row*1.55,y=b-row*.8,r=c.r-row*1.0;
      box(c.x,y,z,r*1.45,.55,1.25,'stone',C.oldStone);
      for(let i=0;i<7;i++){const x=c.x-r*.58+i*r*.19;cyl(x,y+.65,z,.045,1.2,'wood',C.wood);ico(x,y+1.05,z,.42,'leaf',C.leafLight,1.3,.65,.8);}
    }
    cyl(c.x-8,b+4.0,c.z-4,1.25,8.0,'stone',C.light);archInset(1.2,2.4,'dark',V(c.x-8,b+5.2,c.z-2.72));sphere(c.x-8,b+6.2,c.z-4,.42,'metal',C.gold);cone(c.x-8,b+9.0,c.z-4,1.65,2.6,'roof',C.copper);
    box(c.x-8,b+1.7,c.z+7,4.0,3.4,3.2,'stone',0xd8cbb2);B.add('roof','roof',c.x-8,b+3.4,c.z+7,4.6,1.5,3.8,0,0,0,C.terra);
    cyl(c.x-5.4,b+1.2,c.z+7,.18,2.4,'wood',C.wood);box(c.x-5.4,b+2.35,c.z+7,1.8,.18,.18,'wood',C.woodLight);rod(V(c.x-5.4,b+1.2,c.z+7),V(c.x-5.4,b+.3,c.z+7),.08,'metal',C.dark);
    addTree(c.x-9,b,c.z+5,.75,'olive');
  }

  // Waterwheel island: wheel, basin and pump house
  {
    const c=islands.waterwheel,b=c.top+.75;
    box(c.x-5,b+2.3,c.z+1,6.2,4.6,6.0,'stone',C.stone);B.add('roof','roof',c.x-5,b+4.6,c.z+1,6.8,2.0,6.6,0,0,0,C.copper);
    cyl(c.x+3,b+1.0,c.z-1,5.3,1.8,'stone',C.trim);cyl(c.x+3,b+1.95,c.z-1,4.7,.15,'water',0x82b9bd);
    const mount=new THREE.Group();mount.position.set(c.x+3,b+5.1,c.z+3.4);mount.rotation.y=Math.PI/2;scene.add(mount);
    const wheel=new THREE.Group();mount.add(wheel);
    const wheelWood=new THREE.MeshStandardMaterial({color:C.woodLight,map:woodTexture,roughness:.88});
    const bucketWater=new THREE.MeshPhysicalMaterial({color:0x8fc8cc,roughness:.15,metalness:.05,transparent:true,opacity:.78});
    for(const z of [-.7,.7]){const rim=new THREE.Mesh(new THREE.TorusGeometry(5.2,.22,7,36),wheelWood);rim.position.z=z;wheel.add(rim);}
    for(let i=0;i<12;i++){const a=i/12*Math.PI*2;const spoke=new THREE.Mesh(new THREE.BoxGeometry(.22,10.0,.22),wheelWood);spoke.rotation.z=a;wheel.add(spoke);const bucket=new THREE.Mesh(new THREE.BoxGeometry(1.0,.55,.55),wheelWood);bucket.position.set(Math.sin(a)*4.8,Math.cos(a)*4.8,0);bucket.rotation.z=-a;wheel.add(bucket);const water=new THREE.Mesh(new THREE.BoxGeometry(.82,.08,.46),bucketWater);water.position.set(Math.sin(a)*4.8,Math.cos(a)*4.8+.31,0);water.rotation.z=-a;wheel.add(water);}
    cyl(c.x+3,b+5.1,c.z+3.4,.45,2.6,'wood',C.wood,0,0,Math.PI/2);
    rod(V(c.x-2,b+2,c.z+3),V(c.x+3,b+5.1,c.z+3.4),.18,'wood',C.wood);
    for(let i=0;i<10;i++){const t=(i+.5)/10,z=THREE.MathUtils.lerp(c.z+3.4,-90,t),y=THREE.MathUtils.lerp(b+10.25,31.95,t);box(c.x+3,y,z,1.45,.24,1.55,'wood',C.woodLight);box(c.x+3,y+.16,z,1.05,.07,1.5,'water',0x82b9bd);}
    var wheelAnim={wheel,mount};
    const sprayPos=new Float32Array(42*3);const sprayGeo=new THREE.BufferGeometry();sprayGeo.setAttribute('position',new THREE.BufferAttribute(sprayPos,3));
    const spray=new THREE.Points(sprayGeo,new THREE.PointsMaterial({color:0xdaf4f2,size:.22,transparent:true,opacity:.75,depthWrite:false}));scene.add(spray);var sprayAnim={mesh:spray,origin:V(c.x+3,b+4.5,c.z+4.2)};
    for(let i=0;i<3;i++) addTree(c.x-8+i*3,b,c.z-6,.65,'cypress');
  }

  // Lighthouse island
  {
    const c=islands.lighthouse,b=c.top+.75,lx=c.x,lz=c.z-2;
    cyl(lx,b+10.5,lz,2.05,21,'stone',C.light);
    for(let i=0;i<5;i++) cyl(lx,b+2.2+i*4.1,lz,2.09,1.25,'stone',i%2?C.terra:C.light);
    cyl(lx,b+21.2,lz,2.5,.6,'stone',C.trim);
    const lantern=new THREE.Mesh(new THREE.CylinderGeometry(1.75,1.75,3.0,12),new THREE.MeshPhysicalMaterial({color:0xb7d8d5,transparent:true,opacity:.42,roughness:.1,metalness:.1,side:THREE.DoubleSide}));lantern.position.set(lx,b+23.0,lz);scene.add(lantern);
    for(let i=0;i<8;i++){const a=i/8*Math.PI*2;cyl(lx+Math.sin(a)*1.8,b+23,lz+Math.cos(a)*1.8,.07,3.2,'metal',C.dark);}
    cone(lx,b+25.5,lz,2.5,2.4,'roof',C.copper);sphere(lx,b+26.9,lz,.22,'metal',C.gold);
    const lampGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture,color:0xffd58b,transparent:true,opacity:.85,blending:THREE.AdditiveBlending,depthWrite:false}));lampGlow.position.set(lx,b+23,lz);lampGlow.scale.set(8,8,1);scene.add(lampGlow);
    const beamPivot=new THREE.Group();beamPivot.position.set(lx,b+23,lz);scene.add(beamPivot);
    const beamMat=new THREE.MeshBasicMaterial({color:0xffe2a1,transparent:true,opacity:.085,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide});
    const beamGeo=new THREE.ConeGeometry(10,75,24,1,true);beamGeo.translate(0,-37.5,0);
    const beam=new THREE.Mesh(beamGeo,beamMat);beam.rotation.z=Math.PI/2;beamPivot.add(beam);
    const beam2=beam.clone();beam2.rotation.z=-Math.PI/2;beamPivot.add(beam2);var lighthouseAnim={pivot:beamPivot,glow:lampGlow};
    box(c.x+5,b+1.8,c.z+3,6.0,3.6,4.8,'stone',0xdccfb3);B.add('roof','roof',c.x+5,b+3.6,c.z+3,6.6,1.9,5.4,0,0,0,C.terra);
    box(c.x+5,b+1.1,c.z+5.45,1.2,2.2,.15,'wood',C.wood);
    for(let i=0;i<4;i++) box(c.x+3.2+i*.65,b+2.5,c.z+5.55,.45,.8,.05,'cloth',[C.linen,C.copper,C.terra][i%3],0,0,range(-.08,.08));
    rod(V(c.x+8.2,b+.2,c.z+4),V(c.x+9.2,b+4.2,c.z+2.6),.06,'wood',C.wood);
    for(let i=0;i<6;i++) rod(V(c.x+8.3+i*.14,b+.4+i*.62,c.z+3.9-i*.2),V(c.x+9.0+i*.14,b+.4+i*.62,c.z+3.5-i*.2),.045,'wood',C.wood);
    addTree(c.x-6,b,c.z+4,.7,'olive');
  }

  // Ruined temple island
  {
    const c=islands.ruins,b=c.top+.75;
    box(c.x,b+.35,c.z,13,.7,10,'stone',C.oldStone);box(c.x,b+.78,c.z,11.8,.2,8.8,'stone',C.trim);
    for(let i=0;i<5;i++) {
      const x=c.x-4.5+i*2.25,z=c.z-2.8;
      if(i===1||i===3) {const h=i===1?3.5:5.0;cyl(x,b+.9+h/2,z,.48,h,'stone',C.stone);box(x,b+.9+h,z,1.25,.4,1.25,'stone',C.trim);}
      else {cyl(x,b+4.0,z,.5,6.2,'stone',C.stone);box(x,b+7.25,z,1.35,.45,1.35,'stone',C.trim);}
    }
    for(let i=0;i<3;i++){const x=c.x-3.6+i*3.4;box(x,b+8.0,c.z-2.8,3.2,.8,1.3,'stone',C.stone,0,0,range(-.03,.03));}
    const fallen=new THREE.Mesh(new THREE.CylinderGeometry(.48,.55,6.2,10),new THREE.MeshStandardMaterial({color:C.stone,map:stoneTexture,roughness:.9}));fallen.rotation.z=Math.PI/2;fallen.rotation.y=.35;fallen.position.set(c.x+1,b+1.35,c.z+2.1);fallen.castShadow=true;scene.add(fallen);
    for(let i=0;i<7;i++) ico(c.x+range(-5,5),b+1.0,c.z+range(-3,3),range(.35,.8),'stone',C.oldStone,1,.65,1);
    for(const x of [c.x-5.7,c.x+5.7]) for(const z of [c.z+1,c.z+4]) cyl(x,b+2.7,z,.09,5.4,'wood',C.wood);
    for(let i=0;i<3;i++){box(c.x,b+1.5+i*1.6,c.z+2.5,11.6,.14,.18,'wood',C.woodLight);box(c.x,b+1.5+i*1.6,c.z+4,11.6,.14,.18,'wood',C.woodLight);}
    rod(V(c.x-5.7,b+.2,c.z+1),V(c.x+5.7,b+5.4,c.z+1),.07,'wood',C.wood);
    box(c.x+3,b+4.3,c.z+2.5,1.5,1.2,1.2,'stone',C.trim);
    box(c.x-3.8,b+4.9,c.z+2.5,1.2,.35,.7,'wood',C.woodLight);rod(V(c.x-4.1,b+5.1,c.z+2.5),V(c.x-3.5,b+5.1,c.z+2.5),.05,'metal',C.dark);sphere(c.x-3.45,b+5.1,c.z+2.5,.14,'metal',C.dark);
    torus(c.x+4.4,b+4.9,c.z+2.5,.28,'metal',C.dark,Math.PI/2,0,0,1);
    for(let i=0;i<5;i++) addVine(c.x-5+i*2.4,b+7,c.z-2.8,range(2,5),700+i);
    addTree(c.x+5,b+.8,c.z-3,.8,'olive');
  }

  // Small companion islets
  const floatingIslets=[];
  const isletCfg=[[-48,-88,15,6],[-122,8,4,5],[48,112,8,5],[135,-25,-2,4]];
  const isletGrass=new THREE.MeshStandardMaterial({color:C.grass,roughness:.95});
  const isletLeaf=new THREE.MeshStandardMaterial({color:C.leaf,roughness:.95,flatShading:true});
  for(let i=0;i<isletCfg.length;i++) {
    const [x,z,y,r]=isletCfg[i],group=new THREE.Group();group.position.set(x,y,z);scene.add(group);
    const rock=makeRock(0,0,0,r,r*1.7,800+i,20);group.add(rock);
    const top=new THREE.Mesh(new THREE.CylinderGeometry(r*.85,r*.9,.8,14),isletGrass);top.position.y=.2;top.castShadow=true;top.receiveShadow=true;group.add(top);
    if(i%2) {
      const base=new THREE.Mesh(new THREE.CylinderGeometry(1.7,1.9,.35,12),mats.stoneSolid);base.position.y=1.7;group.add(base);
      for(const dx of [-1.1,1.1]){const col=new THREE.Mesh(new THREE.CylinderGeometry(.12,.15,2,8),mats.stoneSolid);col.position.set(dx,1,0);group.add(col);}
      const roof=new THREE.Mesh(new THREE.ConeGeometry(1.8,1.3,12),mats.copperSolid);roof.position.y=2.5;group.add(roof);
    } else {
      const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.16,.22,2.4,7),mats.woodSolid);trunk.position.y=1.5;group.add(trunk);
      for(let k=0;k<3;k++){const crown=new THREE.Mesh(new THREE.ConeGeometry(1.25-k*.22,3.2,8),isletLeaf);crown.position.y=3.0+k*1.25;group.add(crown);}
    }
    floatingIslets.push({group,baseY:y,phase:i*1.7});
  }

  // The unified outer ring road
  const ringOrder=['harbor','monastery','waterwheel','bell','ruins','lighthouse'];
  function gatePavilion(cfg,dir) {
    const x=cfg.x+dir.x*cfg.r*.9,z=cfg.z+dir.z*cfg.r*.9,y=cfg.top+.9,rot=Math.atan2(dir.x,dir.z);
    for(const s of [-1,1]) {const side=V(-dir.z,0,dir.x).multiplyScalar(2.0*s);cyl(x+side.x,y+2.2,z+side.z,.28,4.4,'stone',C.light);}
    archFrame(4.4,5.4,1.0,.42,'stoneSolid',V(x,y,z),V(0,rot,0));
    box(x,y+5.0,z,4.8,.4,2.0,'stone',C.trim,0,rot,0);
    cyl(x,y+5.8,z,1.55,1.2,'stone',C.light);
    addStatic(new THREE.SphereGeometry(1.75,16,10,0,Math.PI*2,0,Math.PI/2),'copperSolid',V(x,y+6.4,z),V(),V(1,.8,1));
    sphere(x,y+8.0,z,.18,'metal',C.gold);
    for(let k=0;k<3;k++){const px=x-dir.x*(k+.5)*.72,pz=z-dir.z*(k+.5)*.72;box(px,cfg.top+.92-k*.17,pz,4.2,.18,.78,'stone',k%2?C.stone:C.trim,0,rot,0);}
  }
  for(let i=0;i<ringOrder.length;i++) {
    const a=islands[ringOrder[i]],b=islands[ringOrder[(i+1)%ringOrder.length]];
    const dir=V(b.x-a.x,0,b.z-a.z).normalize();
    gatePavilion(a,dir);gatePavilion(b,dir.clone().negate());
    const p=V(a.x,a.top+1.55,a.z).addScaledVector(dir,a.r*.9),q=V(b.x,b.top+1.55,b.z).addScaledVector(dir,-b.r*.9);
    const mid=p.clone().lerp(q,.5),out=V(mid.x,0,mid.z).normalize();
    const bulge=i===5?34:9;const control=mid.clone().addScaledVector(out,bulge);control.y=(p.y+q.y)/2+1.0;
    const curve=new THREE.QuadraticBezierCurve3(p,control,q),n=Math.max(3,Math.ceil(curve.getLength()/6.8));
    const ruined=ringOrder[i]==='ruins'||ringOrder[(i+1)%ringOrder.length]==='ruins';
    for(let j=0;j<n;j++) {
      const s0=curve.getPoint(j/n),s1=curve.getPoint((j+1)/n);
      multiArchBridge(s0,s1,3.25,1,ruined?'ruined':'road',false);
      if(j%4===1) addLamp(s0.x,s0.y+.35,s0.z,.66);
      if(ruined && j%2===0){const off=V(-dir.z,0,dir.x).multiplyScalar(range(-1.1,1.1));ico(s0.x+off.x,s0.y+.18,s0.z+off.z,range(.12,.28),'stone',C.oldStone,1,.45,1);}
    }
    if(curve.getLength()>55) {
      const m=curve.getPoint(.5);cyl(m.x,m.y+.1,m.z,2.6,.5,'stone',C.light);
      for(let k=0;k<10;k++){const aa=k/10*Math.PI*2;cyl(m.x+Math.sin(aa)*2.4,m.y+.85,m.z+Math.cos(aa)*2.4,.055,1.2,'metal',C.dark);}
      torus(m.x,m.y+1.45,m.z,2.4,'metal',C.dark,Math.PI/2,0,0,.04);
    }
  }
  for(let i=0;i<12;i++){const a=i/12*Math.PI*2;if(Math.abs(Math.atan2(Math.sin(a),Math.cos(a)))<.25)continue;const x=Math.sin(a)*42.8,z=Math.cos(a)*42.8;flag(x,25.0,z,a,1,i%2?C.gold:C.terra);}
  flag(-6.4,26.0,42.7,0,1,C.gold);flag(6.4,26.0,42.7,0,1,C.gold);

  // Instanced waving flags
  const flagGeometry=new THREE.PlaneGeometry(2.4,1.1,10,3);flagGeometry.translate(1.2,0,0);
  const flagMesh=new THREE.InstancedMesh(flagGeometry,mats.cloth,flagData.length);
  {const d=new THREE.Object3D();flagData.forEach((f,i)=>{d.position.set(f.x,f.y,f.z);d.rotation.set(0,f.rot,0);d.scale.setScalar(f.s);d.updateMatrix();flagMesh.setMatrixAt(i,d.matrix);flagMesh.setColorAt(i,new THREE.Color(f.color));});}
  flagMesh.instanceMatrix.needsUpdate=true;flagMesh.instanceColor.needsUpdate=true;flagMesh.castShadow=true;flagMesh.computeBoundingSphere();scene.add(flagMesh);

  // Bell hammer and circling birds
  const bellHammer=new THREE.Group();bellHammer.position.set(islands.bell.x,islands.bell.top+.75+19*.86,islands.bell.z+2.3);scene.add(bellHammer);
  const hammerRod=new THREE.Mesh(new THREE.CylinderGeometry(.07,.07,2.2,6),new THREE.MeshStandardMaterial({color:C.wood,roughness:.8}));hammerRod.position.y=-1.0;bellHammer.add(hammerRod);
  const hammerHead=new THREE.Mesh(new THREE.SphereGeometry(.28,8,6),new THREE.MeshStandardMaterial({color:C.gold,metalness:.6,roughness:.35}));hammerHead.position.y=-2.1;bellHammer.add(hammerHead);

  const birdGeo=new THREE.BufferGeometry();
  birdGeo.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0, -1.1,.18,.25, -.25,0,-.2, 0,0,0, 1.1,.18,.25, .25,0,-.2],3));birdGeo.computeVertexNormals();
  const birdMesh=new THREE.InstancedMesh(birdGeo,new THREE.MeshBasicMaterial({color:0x2f3d42,side:THREE.DoubleSide}),30);
  birdMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);birdMesh.frustumCulled=false;scene.add(birdMesh);
  const birdData=[];
  for(let i=0;i<30;i++) birdData.push({flock:i<16?0:i<24?1:2,phase:random()*Math.PI*2,radius:range(.75,1.2),height:range(-3,4),speed:range(.11,.17)});
  const birdDummy=new THREE.Object3D();

  // Soft contact shadows beneath the largest monuments
  cyl(0,23.72,-4,17.2,.04,'shadow',0x1d2b2d);
  cyl(islands.harbor.x+2,islands.harbor.top+.82,islands.harbor.z-4,6.4,.04,'shadow',0x1d2b2d);
  cyl(islands.bell.x,islands.bell.top+.82,islands.bell.z,4.2,.04,'shadow',0x1d2b2d);

  B.finish();
  finishStatics();

  // Viewpoints and camera interaction
  const views=[
    {name:'全景',target:[0,16,0],position:[175,108,238],min:120,max:470,phi:[.22,1.48]},
    {name:'岛底 · 晶簇与神像',target:[0,-31,10],position:[56,-16,82],min:45,max:150,phi:[.55,1.72]},
    {name:'城门与城墙',target:[0,12,42],position:[28,25,82],min:18,max:100,phi:[.35,1.52]},
    {name:'下城集市',target:[-17,12.5,25],position:[-5,28,36],min:10,max:68,phi:[.3,1.5]},
    {name:'学院庭院与钟楼',target:[24,26,8],position:[50,51,38],min:18,max:80,phi:[.28,1.5]},
    {name:'大台阶与礼仪广场',target:[0,28,27],position:[0,24,65],min:18,max:92,phi:[.3,1.52]},
    {name:'主殿',target:[0,43,-3],position:[-47,55,62],min:24,max:125,phi:[.25,1.5]},
    {name:'尖塔与水晶球',target:[0,79,-6],position:[21,88,23],min:11,max:62,phi:[.18,1.46]},
    {name:'水系 · 蓄水池与瀑布',target:[4,18,-24],position:[57,39,-67],min:22,max:130,phi:[.25,1.52]},
    {name:'水车岛与渡槽',target:[0,33,-94],position:[38,50,-128],min:20,max:110,phi:[.22,1.5]},
    {name:'飞艇港岛',target:[-90,20,60],position:[-132,39,103],min:23,max:110,phi:[.25,1.5]},
    {name:'钟塔岛与悬索桥',target:[80,24,-53],position:[116,40,-24],min:20,max:100,phi:[.25,1.5]},
    {name:'修道院岛与葡萄园',target:[-82,13,-48],position:[-116,30,-14],min:18,max:88,phi:[.25,1.5]},
    {name:'灯塔岛',target:[104,14,74],position:[142,35,114],min:17,max:88,phi:[.22,1.48]},
    {name:'废墟岛与断桥',target:[100,10,2],position:[135,28,37],min:17,max:84,phi:[.25,1.5]},
    {name:'外环道路',target:[0,11,0],position:[188,96,188],min:145,max:440,phi:[.22,1.43]}
  ];
  let currentView=0,transition=null,exporting=false,exportTime=0,normalTime=0;
  const orbit={theta:0,phi:1,radius:300,target:V()},desired={theta:0,phi:1,radius:300,target:V()};
  function syncOrbit(position,target) {
    const off=position.clone().sub(target),radius=off.length();
    orbit.target.copy(target);desired.target.copy(target);
    orbit.radius=desired.radius=radius;
    orbit.theta=desired.theta=Math.atan2(off.x,off.z);
    orbit.phi=desired.phi=Math.acos(THREE.MathUtils.clamp(off.y/radius,-1,1));
  }
  function applyOrbit() {
    const s=Math.sin(orbit.phi)*orbit.radius;
    camera.position.set(orbit.target.x+s*Math.sin(orbit.theta),orbit.target.y+Math.cos(orbit.phi)*orbit.radius,orbit.target.z+s*Math.cos(orbit.theta));
    camera.lookAt(orbit.target);
  }
  function updateViewUI() {
    $('view-index').textContent=String(currentView+1).padStart(2,'0');
    $('view-name').textContent=views[currentView].name;
    document.querySelectorAll('.view-item').forEach((el,i)=>el.classList.toggle('active',i===currentView));
  }
  function closePanel() { $('view-panel').hidden=true;$('view-button').setAttribute('aria-expanded','false'); }
  function setView(index,instant=false) {
    if(exporting) return;
    index=THREE.MathUtils.clamp(index,0,views.length-1);currentView=index;updateViewUI();closePanel();
    const v=views[index],endTarget=V(...v.target),endPos=V(...v.position);
    if(instant) {camera.position.copy(endPos);camera.lookAt(endTarget);syncOrbit(endPos,endTarget);transition=null;return;}
    transition={start:performance.now(),duration:1650,fromPos:camera.position.clone(),fromTarget:orbit.target.clone(),toPos:endPos,toTarget:endTarget};
  }
  const viewList=$('view-list');
  views.forEach((v,i)=>{
    const b=document.createElement('button');b.type='button';b.className='view-item'+(i===0?' active':'');
    b.innerHTML=`<b>${String(i+1).padStart(2,'0')}</b><span>${v.name}</span>`;b.addEventListener('click',()=>setView(i));viewList.appendChild(b);
  });
  $('view-button').addEventListener('click',()=>{const open=$('view-panel').hidden;$('view-panel').hidden=!open;$('view-button').setAttribute('aria-expanded',String(open));});
  document.addEventListener('pointerdown',(e)=>{if(!$('view-switcher').contains(e.target))closePanel();});
  document.addEventListener('keydown',(e)=>{
    if(exporting) return;
    if(e.key==='Escape'){closePanel();return;}
    if(e.key==='ArrowRight'){e.preventDefault();setView((currentView+1)%views.length);}
    if(e.key==='ArrowLeft'){e.preventDefault();setView((currentView+views.length-1)%views.length);}
    if(e.key.toLowerCase()==='h'){$('view-button').click();}
    if(/^[1-9]$/.test(e.key))setView(Number(e.key)-1);
  });

  let dragging=false,lastX=0,lastY=0;
  canvas.addEventListener('pointerdown',(e)=>{
    if(e.button!==0||exporting)return;dragging=true;lastX=e.clientX;lastY=e.clientY;canvas.classList.add('dragging');canvas.setPointerCapture(e.pointerId);
    if(transition){transition=null;syncOrbit(camera.position,orbit.target);}
  });
  canvas.addEventListener('pointermove',(e)=>{
    if(!dragging||exporting)return;const dx=e.clientX-lastX,dy=e.clientY-lastY;lastX=e.clientX;lastY=e.clientY;
    desired.theta-=dx*.005;desired.phi=THREE.MathUtils.clamp(desired.phi-dy*.004,views[currentView].phi[0],views[currentView].phi[1]);
  });
  const endDrag=()=>{dragging=false;canvas.classList.remove('dragging');};
  canvas.addEventListener('pointerup',endDrag);canvas.addEventListener('pointercancel',endDrag);
  canvas.addEventListener('wheel',(e)=>{
    if(exporting)return;e.preventDefault();if(transition){transition=null;syncOrbit(camera.position,orbit.target);}
    desired.radius=THREE.MathUtils.clamp(desired.radius*Math.exp(e.deltaY*.001),views[currentView].min,views[currentView].max);
  },{passive:false});
  canvas.addEventListener('contextmenu',(e)=>e.preventDefault());

  function updateCamera(now) {
    if(transition) {
      const t=THREE.MathUtils.clamp((now-transition.start)/transition.duration,0,1),e=t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
      camera.position.lerpVectors(transition.fromPos,transition.toPos,e);orbit.target.lerpVectors(transition.fromTarget,transition.toTarget,e);camera.lookAt(orbit.target);
      if(t>=1){const p=camera.position.clone(),q=orbit.target.clone();transition=null;syncOrbit(p,q);}return;
    }
    let da=desired.theta-orbit.theta;da=Math.atan2(Math.sin(da),Math.cos(da));orbit.theta+=da*.13;
    orbit.phi+=(desired.phi-orbit.phi)*.13;orbit.radius+=(desired.radius-orbit.radius)*.13;orbit.target.lerp(desired.target,.13);applyOrbit();
  }

  // Fourteen-shot, 60-second camera tour
  function shot(duration,fromPos,toPos,fromTarget,toTarget,options={}) {
    return {duration,fromPos:V(...fromPos),toPos:V(...toPos),fromTarget:V(...fromTarget),toTarget:V(...toTarget),fov:options.fov||42,toFov:options.toFov||options.fov||42,posPath:options.posPath, targetPath:options.targetPath};
  }
  const tour=[
    shot(4.5,[230,-32,320],[175,108,238],[0,2,0],[0,18,0],{fov:43,toFov:42}),
    shot(5.0,[175,108,238],[-175,108,-238],[0,18,0],[0,19,0],{posPath:[[175,108,238],[265,124,-55],[-175,108,-238]],targetPath:[[0,18,0],[0,22,0],[0,19,0]]}),
    shot(4.5,[84,-37,114],[53,-3,83],[0,-38,4],[0,-15,24],{posPath:[[84,-37,114],[69,-21,101],[53,-3,83]],targetPath:[[0,-38,4],[0,-27,12],[0,-15,24]],fov:45,toFov:43}),
    shot(4.0,[13,20,76],[-17,19,25],[0,12,42],[-17,13,25],{posPath:[[13,20,76],[.7,13.8,47],[.7,12.8,37],[-6,15.5,32],[-12,17.5,28],[-17,19,25]],targetPath:[[0,12,42],[0,11.5,40],[0,13,31],[-8,14,28],[-14,14,25],[-17,13,25]]}),
    shot(3.5,[54,38,-18],[37,39,32],[26,28,-4],[22,27,17],{posPath:[[54,38,-18],[45,40,8],[37,39,32]],targetPath:[[26,28,-4],[23,27,8],[22,27,17]]}),
    shot(4.0,[0,18,62],[0,40,35],[0,25,25],[0,44,1],{fov:43,toFov:41}),
    shot(4.0,[-49,48,63],[-17,50,29],[0,41,0],[0,47,-5],{fov:43,toFov:40}),
    shot(4.0,[24,58,26],[8,87,14],[0,57,-6],[0,81,-6],{fov:38,toFov:35}),
    shot(5.5,[20,43,-125],[120,-25,45],[0,34,-103],[38,-20,18],{posPath:[[20,43,-125],[-12,42,-82],[20,40,-45],[62,22,8],[120,-25,45]],targetPath:[[0,34,-103],[0,34,-65],[0,27,-25],[34,11,12],[38,-20,18]],fov:44,toFov:43}),
    shot(4.0,[-137,36,45],[-116,30,68],[-90,18,60],[-90,19,60],{fov:43,toFov:41}),
    shot(4.0,[116,30,-24],[91,32,-47],[80,25,-53],[80,26,-53],{fov:42,toFov:40}),
    shot(3.5,[-122,32,-8],[-108,28,-28],[-82,13,-48],[-82,14,-48],{fov:43,toFov:41}),
    shot(4.5,[129,25,29],[175,52,145],[100,10,2],[104,15,74],{posPath:[[129,25,29],[135,30,60],[160,45,110],[175,52,145]],targetPath:[[100,10,2],[103,10,40],[104,14,74],[104,15,74]],fov:42,toFov:40}),
    shot(5.0,[-175,96,236],[-205,121,286],[0,20,0],[0,20,0],{fov:43,toFov:42})
  ];
  let tourDuration=0;for(const s of tour)tourDuration+=s.duration;
  for(const s of tour){if(s.posPath)s.posCurve=new THREE.CatmullRomCurve3(s.posPath.map(p=>V(...p)));if(s.targetPath)s.targetCurve=new THREE.CatmullRomCurve3(s.targetPath.map(p=>V(...p)));}
  function applyTour(time) {
    let t=THREE.MathUtils.clamp(time,0,tourDuration-.0001),acc=0,active=tour[tour.length-1];
    for(const s of tour){if(t<acc+s.duration){active=s;break;}acc+=s.duration;}
    const u=THREE.MathUtils.clamp((t-acc)/active.duration,0,1);
    const p=active.posCurve?active.posCurve.getPointAt(u):active.fromPos.clone().lerp(active.toPos,u);
    const q=active.targetCurve?active.targetCurve.getPointAt(u):active.fromTarget.clone().lerp(active.toTarget,u);
    camera.position.copy(p);camera.lookAt(q);orbit.target.copy(q);
    camera.fov=THREE.MathUtils.lerp(active.fov,active.toFov,u);camera.updateProjectionMatrix();
  }

  // Deterministic world animation
  const floatRocks=[];
  const floatMat=new THREE.MeshStandardMaterial({color:0x77766e,roughness:.98,flatShading:true});
  for(let i=0;i<22;i++) {
    const a=random()*Math.PI*2,r=range(52,125),mesh=new THREE.Mesh(new THREE.IcosahedronGeometry(range(.45,1.65),0),floatMat);
    mesh.position.set(Math.sin(a)*r,range(-32,8),Math.cos(a)*r);mesh.scale.set(1,range(.65,1.4),1);mesh.castShadow=true;scene.add(mesh);
    floatRocks.push({mesh,baseY:mesh.position.y,phase:random()*Math.PI*2,speed:range(.025,.07)});
  }
  const bellRingMaterial=new THREE.MeshBasicMaterial({color:0xe7c982,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending});
  const bellRings=[];
  for(let i=0;i<2;i++){const r=new THREE.Mesh(new THREE.TorusGeometry(3.2,.045,5,48),bellRingMaterial.clone());r.position.set(islands.bell.x,islands.bell.top+21,islands.bell.z);r.rotation.x=Math.PI/2;scene.add(r);bellRings.push(r);}
  airshipAnim.baseY=airshipAnim.group.position.y;

  function updateWorld(t) {
    const cycle=t%36,bellP=cycle>=7&&cycle<10?(cycle-7)/3:-1,craneP=cycle>=12&&cycle<17?(cycle-12)/5:-1,gustP=cycle>=4&&cycle<8?(cycle-4)/4:-1;
    const gust=gustP>=0?Math.sin(gustP*Math.PI):0;
    for(const u of windUniforms){u.uWindTime.value=t;u.uWindGust.value=gust;}
    for(const m of cloudLayers)m.uniforms.uTime.value=t;
    deckMaterial.uniforms.uTime.value=t;
    for(const m of fallMaterials)m.uniforms.uTime.value=t;
    waterTexture.offset.set(t*.003,-t*.026);
    smokePuffs.forEach((s,i)=>{const p=(t*.075+s.userData.phase)%1;s.position.set(-23.7+Math.sin(t*.4+i)*.35+p*1.8,17.2+p*6.5,29.6+Math.cos(t*.3+i)*.25);s.material.opacity=Math.sin(p*Math.PI)*.17;s.scale.set(1.4+p*3.2,1.2+p*2.6,1);});
    mistPuffs.forEach((s,i)=>{const d=s.userData,w=Math.sin(t*.38+d.phase);s.position.set(d.baseX+Math.sin(t*.17+d.phase)*1.3,d.baseY+w*.65,d.baseZ+Math.cos(t*.14+d.phase)*.8);s.scale.set(d.sx*(1+w*.08),d.sy*(1-w*.06),1);s.material.opacity=.28+w*.06;});
    sun.position.x=-150+Math.sin(t*.015)*22;sun.position.z=115+Math.cos(t*.012)*18;
    cloudShadows.forEach((s,i)=>{s.mesh.position.x=s.baseX+Math.sin(t*.025+s.phase)*7;s.mesh.position.z=s.baseZ+Math.cos(t*.019+s.phase)*5;s.mesh.rotation.z=Math.sin(t*.011+s.phase)*.25;});
    crystalRings.forEach((r,i)=>{r.rotation.x=.35+i*.9+t*(.075+i*.025);r.rotation.y=i*.7+t*(.105-i*.018);r.rotation.z=.4+i*.8+t*.045;});
    const pulse=1+Math.sin(t*1.25)*.045;crystalCore.scale.setScalar(pulse);crystalGlow.material.opacity=.66+Math.sin(t*1.25)*.09;
    crystalSphere.material.emissiveIntensity=.5+Math.sin(t*1.25)*.08;mats.crystal.emissiveIntensity=.78+Math.sin(t*.72)*.16;
    wheelAnim.wheel.rotation.z=-t*.23;
    const sp=sprayAnim.mesh.geometry.attributes.position;
    for(let i=0;i<sp.count;i++){const ph=i*.618,cy=(t*.55+ph)%1;sp.setXYZ(i,sprayAnim.origin.x+Math.sin(ph*9)*cy*2.3,sprayAnim.origin.y+Math.sin(cy*Math.PI)*1.7-cy*3.2,sprayAnim.origin.z+cy*3.8);}
    sp.needsUpdate=true;
    airshipAnim.group.position.y=airshipAnim.baseY+Math.sin(t*.42)*.55;airshipAnim.group.rotation.z=Math.sin(t*.31)*.025;airshipAnim.group.rotation.y=Math.sin(t*.17)*.018;airshipAnim.prop.rotation.x=t*7.5;
    airshipAnim.group.updateMatrixWorld(true);
    const moorAttach=airshipAnim.group.localToWorld(V(3,-1,0)),moorMid=airshipAnim.towerPoint.clone().lerp(moorAttach,.5),moorCtrl=moorMid.clone().add(V(0,-1.2+Math.sin(t*.42)*.28,0));
    const moorCurve=new THREE.QuadraticBezierCurve3(airshipAnim.towerPoint,moorCtrl,moorAttach),moorPos=airshipAnim.mooringLine.geometry.attributes.position;
    for(let i=0;i<moorPos.count;i++){const p=moorCurve.getPoint(i/(moorPos.count-1));moorPos.setXYZ(i,p.x,p.y,p.z);}moorPos.needsUpdate=true;
    lighthouseAnim.pivot.rotation.y=t*.16-3.2;lighthouseAnim.glow.material.opacity=.76+Math.sin(t*1.8)*.1;
    if(craneP>=0){const lift=Math.sin(craneP*Math.PI)*4.7;craneAnim.crate.position.set(5.8,1.25+lift,0);const len=6.9-(1.25+lift);craneAnim.cable.scale.y=len;craneAnim.cable.position.set(5.8,6.9-len/2,0);}else{craneAnim.crate.position.set(5.8,1.25,0);craneAnim.cable.scale.y=5.65;craneAnim.cable.position.set(5.8,4.075,0);}
    bellHammer.rotation.z=bellP>=0?Math.sin(bellP*Math.PI*5)*.58*(1-bellP):0;
    bellRings.forEach((r,i)=>{const p=bellP>=0?(bellP-i*.12):-1;r.visible=p>=0&&p<1;if(r.visible){r.scale.setScalar(1+p*2.4);r.material.opacity=(1-p)*.34;}});
    const scatter=bellP>=0?Math.sin(bellP*Math.PI)*1.9:0;
    birdData.forEach((b,i)=>{
      const centers=[V(0,58,-5),V(80,34,-53),V(101,20,2)],radii=[37,17,22],c=centers[b.flock],a=b.phase+t*b.speed,r=radii[b.flock]*b.radius+scatter*(b.flock===1?1:.25);
      birdDummy.position.set(c.x+Math.sin(a)*r,c.y+b.height+scatter*5+Math.sin(t*.7+b.phase)*1.2,c.z+Math.cos(a)*r);
      birdDummy.rotation.set(Math.sin(t*7+b.phase)*.12,-a+Math.PI/2,Math.sin(t*7+b.phase)*.18);birdDummy.scale.set(.85,.8+Math.sin(t*8+b.phase)*.32,.85);birdDummy.updateMatrix();birdMesh.setMatrixAt(i,birdDummy.matrix);
    });birdMesh.instanceMatrix.needsUpdate=true;
    floatRocks.forEach((f,i)=>{f.mesh.position.y=f.baseY+Math.sin(t*.32+f.phase)*1.1;f.mesh.rotation.x=t*f.speed;f.mesh.rotation.y=t*f.speed*.7+f.phase;});
    floatingIslets.forEach((f,i)=>{f.group.position.y=f.baseY+Math.sin(t*.24+f.phase)*.75;f.group.rotation.y=t*.012+f.phase;});
  }

  function resize() {
    const w=window.innerWidth,h=window.innerHeight;renderer.setPixelRatio(exporting?1:Math.min(window.devicePixelRatio||1,1.65));renderer.setSize(w,h,false);
    camera.aspect=w/h;camera.updateProjectionMatrix();for(const m of cloudLayers)m.uniforms.uScale.value=h*renderer.getPixelRatio();
  }
  window.addEventListener('resize',resize);

  let exportRestore=null;
  window.videoExport={
    runs:['tour'],
    async begin(run,options={}) {
      if(run!=='tour')throw new Error('Unknown export run: '+run);
      if(exporting)return {frames:Math.round(tourDuration*(options.fps||3))};
      exportRestore={position:camera.position.clone(),target:orbit.target.clone(),view:currentView,fov:camera.fov};
      exporting=true;exportTime=0;document.body.classList.add('exporting');resize();updateWorld(0);applyTour(0);renderer.render(scene,camera);
      return {frames:Math.round(tourDuration*(options.fps||3))};
    },
    async frame(i) {
      if(!exporting)throw new Error('Call videoExport.begin() before frame().');
      exportTime=i/(window.__exportFps||3);updateWorld(exportTime);applyTour(exportTime);renderer.render(scene,camera);
      await new Promise(resolve=>requestAnimationFrame(resolve));return true;
    },
    end() {
      if(!exporting)return;exporting=false;document.body.classList.remove('exporting');resize();
      if(exportRestore){currentView=exportRestore.view;camera.position.copy(exportRestore.position);camera.fov=exportRestore.fov;camera.updateProjectionMatrix();syncOrbit(exportRestore.position,exportRestore.target);camera.lookAt(orbit.target);updateViewUI();}
      exportRestore=null;clock.getDelta();
    }
  };
  const originalBegin=window.videoExport.begin;
  window.videoExport.begin=async function(run,options={}){window.__exportFps=options.fps||3;return originalBegin.call(this,run,options);};

  window.addEventListener('error',(e)=>{if(!window.__sceneReady)fail(e.message||'未知运行错误');});
  window.__celestial={scene,camera,renderer,views,setView,tourDuration};
  syncOrbit(camera.position,V(0,16,0));applyOrbit();updateWorld(0);resize();renderer.render(scene,camera);
  window.__sceneReady=true;
  requestAnimationFrame(()=>{$('loading').classList.add('done');});

  let previous=performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt=Math.min((now-previous)/1000,.05);previous=now;
    if(exporting)return;
    normalTime+=dt;updateWorld(normalTime);updateCamera(now);renderer.render(scene,camera);
  }
  requestAnimationFrame(animate);
})();
