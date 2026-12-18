/* Nested OS — 三维显示设备（Three.js 共享渲染器）
 * 边界：设备按程序提交的场景资源与逐时刻状态绘制，不推进场景状态；
 * 相同提交得到相同画面。所有视图共享一个 WebGL 上下文（突破上下文数量上限）。
 * 上下文丢失后从已保存的提交数据重建。
 */
const THREE = window.THREE;

// ---------- Lisp 数据读取辅助 ----------
function s(v) { return (v && typeof v === 'object' && v.$t === 'sym') ? v.v : v; }
function isList(v) { return Array.isArray(v); }
// 找 (key value...) 子表
function sub(list, key) {
  if (!isList(list)) return null;
  for (const item of list) {
    if (isList(item) && item.length > 0 && s(item[0]) === key) return item;
  }
  return null;
}
function subAll(list, key) {
  const out = [];
  if (!isList(list)) return out;
  for (const item of list) {
    if (isList(item) && item.length > 0 && s(item[0]) === key) out.push(item);
  }
  return out;
}
function val(list, key, def) {
  const sb = sub(list, key);
  if (!sb || sb.length < 2) return def;
  return s(sb[1]);
}
function nums(list, key, count, def) {
  const sb = sub(list, key);
  if (!sb) return def;
  const out = [];
  for (let i = 1; i < sb.length && out.length < count; i++) out.push(Number(s(sb[i])) || 0);
  while (out.length < count) out.push(def || 0);
  return out;
}

// ---------- 程序化贴图 ----------
function makeTextTexture(text, fg, bg, w, h) {
  const c = document.createElement('canvas');
  c.width = w || 256; c.height = h || 160;
  const g = c.getContext('2d');
  g.fillStyle = bg || '#6a3fa0';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = fg || '#f2c230';
  g.font = 'bold ' + Math.floor(c.height * 0.72) + 'px "Arial Black", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, c.width / 2, c.height / 2 + 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function makeHelipadTexture(mark, markColor, baseColor) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = baseColor || '#3a3a42';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = markColor || '#f2c230';
  g.lineWidth = 10;
  g.beginPath(); g.arc(128, 128, 110, 0, Math.PI * 2); g.stroke();
  g.fillStyle = markColor || '#f2c230';
  g.font = 'bold 150px sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(mark || 'H', 128, 136);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 圆形柔边粒子贴图
let _particleTex = null;
function particleTexture() {
  if (_particleTex) return _particleTex;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  _particleTex = new THREE.CanvasTexture(c);
  return _particleTex;
}

// ---------- 显示设备 ----------
const Display3D = {
  renderer: null,
  scenes: {},        // key: carrierId + '/' + sceneId -> runtime
  lost: false,
  _canvas: null,

  init() {
    if (this.renderer) return true;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 64; canvas.height = 64;
      this._canvas = canvas;
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: false });
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.05;
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.lost = true;
        console.warn('[Display3D] WebGL context lost');
      }, false);
      canvas.addEventListener('webglcontextrestored', () => {
        this.lost = false;
        console.warn('[Display3D] WebGL context restored, rebuilding');
        this.rebuildAll();
      }, false);
      if (window.Host && window.Host.DisplayDevice) window.Host.DisplayDevice.hookThree(true);
      window.Host.Display3D = this;
      return true;
    } catch (e) {
      console.error('[Display3D] init failed:', e);
      return false;
    }
  },

  key(carrierId, sceneId) { return carrierId + '/' + sceneId; },

  // ---------- 场景构建 ----------
  onSceneLoad(carrierId, sceneId, resource) {
    if (!this.renderer && !this.init()) return;
    const key = this.key(carrierId, sceneId);
    // 保存原始数据用于上下文恢复
    const rt = { carrierId, sceneId, resource, state: null, views: {}, scene: null, parts: {}, rotors: {}, emitters: {}, cameras: {}, dispose: [] };
    this.scenes[key] = rt;
    this.buildScene(rt);
  },

  buildScene(rt) {
    const res = rt.resource;
    if (!isList(res)) return;
    const scene = new THREE.Scene();
    rt.scene = scene;
    rt.parts = {}; rt.rotors = {}; rt.emitters = {}; rt.cameras = {};

    // 环境
    const env = sub(res, 'env');
    if (env) {
      const fog = sub(env, 'fog');
      if (fog) scene.fog = new THREE.Fog(new THREE.Color(s(fog[1])), 30, 60 / (Number(s(fog[2])) || 0.0035) * 0.35);
      const skyTop = new THREE.Color(val(env, 'sky-top', '#0b1026'));
      const skyHorizon = new THREE.Color(val(env, 'sky-horizon', '#3a2a5a'));
      // 天空穹顶（顶点色渐变）
      const skyGeo = new THREE.SphereGeometry(900, 24, 16);
      const colors = [];
      const pos = skyGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) / 900;
        const t = Math.max(0, Math.min(1, (y + 0.15) / 0.9));
        const c = skyHorizon.clone().lerp(skyTop, t);
        colors.push(c.r, c.g, c.b);
      }
      skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      const skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
      const sky = new THREE.Mesh(skyGeo, skyMat);
      scene.add(sky);
      rt.dispose.push(skyGeo, skyMat);

      const sun = sub(env, 'sun');
      if (sun) {
        const dir = nums(sun, 'dir', 3, [0, -1, 0]);
        const light = new THREE.DirectionalLight(new THREE.Color(val(sun, 'color', '#ffffff')), Number(val(sun, 'intensity', 2)) || 2);
        light.position.set(dir[0] * 100, Math.abs(dir[1]) * 100 + 40, dir[2] * 100);
        if (val(sun, 'shadow', 'true') === 'true' || val(sun, 'shadow', true) === true) {
          light.castShadow = true;
          light.shadow.mapSize.set(2048, 2048);
          light.shadow.camera.left = -90; light.shadow.camera.right = 90;
          light.shadow.camera.top = 90; light.shadow.camera.bottom = -90;
          light.shadow.camera.near = 1; light.shadow.camera.far = 400;
          light.shadow.bias = -0.0004;
        }
        scene.add(light);
        scene.add(light.target);
        rt.sun = light;
      }
      const amb = sub(env, 'ambient');
      if (amb) {
        const hemi = new THREE.HemisphereLight(new THREE.Color(val(amb, 'sky', '#8fa8d8')), new THREE.Color(val(amb, 'ground', '#4a3a2a')), Number(val(amb, 'intensity', 0.6)) || 0.6);
        scene.add(hemi);
      }
    }

    // 材质表
    const mats = {};
    const matsList = sub(res, 'materials');
    if (matsList) {
      for (const m of subAll(matsList, 'mat')) {
        const id = val(m, 'id', 'm' + Object.keys(mats).length);
        const tex = sub(m, 'texture');
        let map = null;
        if (tex) {
          const tt = sub(tex, 'text');
          if (tt) map = makeTextTexture(s(tt[1]), s(tt[2]), s(tt[3]), Number(s(tt[4])) || 256, Number(s(tt[5])) || 160);
        }
        const opacity = val(m, 'opacity', null);
        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(val(m, 'color', '#888888')),
          roughness: Number(val(m, 'rough', 0.5)) || 0.5,
          metalness: Number(val(m, 'metal', 0.1)) || 0.1,
          map: map,
          transparent: opacity !== null,
          opacity: opacity !== null ? Number(opacity) : 1.0
        });
        mats[id] = mat;
        rt.dispose.push(mat);
        if (map) rt.dispose.push(map);
      }
    }
    rt.mats = mats;

    // 地形
    const terrain = sub(res, 'terrain');
    if (terrain) this.buildTerrain(rt, terrain);

    // 物体
    const objects = sub(res, 'objects');
    if (objects) this.buildObjects(rt, objects, mats);

    // 直升机
    const heli = sub(res, 'heli');
    if (heli) this.buildHeli(rt, heli, mats);

    // 镜头定义
    const cams = sub(res, 'cameras');
    if (cams) {
      for (const c of subAll(cams, 'camera')) {
        const id = val(c, 'id', 'cam');
        rt.cameras[id] = { def: c, camera: new THREE.PerspectiveCamera(55, 1, 0.1, 1200) };
      }
    }
    if (!rt.cameras['free']) rt.cameras['free'] = { def: null, camera: new THREE.PerspectiveCamera(55, 1, 0.1, 1200) };
  },

  buildTerrain(rt, terrain) {
    const size = Number(val(terrain, 'size', 400)) || 400;
    const seg = Number(val(terrain, 'seg', 40)) || 40;
    const heightsNode = sub(terrain, 'heights');
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colorLow = new THREE.Color(val(terrain, 'color-low', '#2e4a2e'));
    const colorHigh = new THREE.Color(val(terrain, 'color-high', '#6a5a44'));
    const colorRock = new THREE.Color(val(terrain, 'color-rock', '#5a5250'));
    const colors = [];
    if (heightsNode) {
      for (let i = 0; i < pos.count; i++) {
        const ix = i % (seg + 1);
        const iz = Math.floor(i / (seg + 1));
        const row = heightsNode[iz + 1];
        let h = 0;
        if (isList(row) && ix + 1 < row.length) h = Number(s(row[ix + 1])) || 0;
        pos.setY(i, h);
        const t = Math.max(0, Math.min(1, h / 22));
        const c = colorLow.clone().lerp(colorHigh, t);
        if (h > 14) c.lerp(colorRock, Math.min(1, (h - 14) / 12));
        colors.push(c.r, c.g, c.b);
      }
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.0 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    rt.scene.add(mesh);
    rt.terrain = mesh;
    rt.terrainSize = size;
    rt.dispose.push(geo, mat);
  },

  buildObjects(rt, objects, mats) {
    const getMat = (id, fallback) => mats[id] || new THREE.MeshStandardMaterial({ color: new THREE.Color(fallback || '#888888'), roughness: 0.8 });
    for (const obj of subAll(objects, 'helipad')) {
      const pos = nums(obj, 'pos', 3, [0, 0, 0]);
      const radius = Number(val(obj, 'radius', 10)) || 10;
      const g = new THREE.CylinderGeometry(radius, radius, 0.3, 32);
      const tex = makeHelipadTexture(val(obj, 'marking', 'H'), val(obj, 'mark-color', '#f2c230'), val(obj, 'color', '#3a3a42'));
      const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.receiveShadow = true;
      rt.scene.add(mesh);
      rt.dispose.push(g, m, tex);
    }
    for (const obj of subAll(objects, 'building')) {
      const pos = nums(obj, 'pos', 3, [0, 0, 0]);
      const size = nums(obj, 'size', 3, [10, 10, 10]);
      const baseY = Number(val(obj, 'base-y', 0)) || 0;
      const g = new THREE.BoxGeometry(size[0], size[1], size[2]);
      const m = getMat(null, val(obj, 'color', '#6a7080'));
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(pos[0], baseY + size[1] / 2, pos[2]);
      mesh.castShadow = true; mesh.receiveShadow = true;
      rt.scene.add(mesh);
      rt.dispose.push(g);
      // 窗户灯带
      const wg = new THREE.BoxGeometry(size[0] * 1.01, size[1] * 0.08, size[2] * 1.01);
      const wm = new THREE.MeshStandardMaterial({ color: new THREE.Color('#ffd890'), emissive: new THREE.Color('#ffb050'), emissiveIntensity: 0.6 });
      for (let f = 1; f < Math.floor(size[1] / 4); f++) {
        const wmesh = new THREE.Mesh(wg, wm);
        wmesh.position.set(pos[0], baseY + f * 4, pos[2]);
        rt.scene.add(wmesh);
      }
      rt.dispose.push(wg, wm);
    }
    for (const obj of subAll(objects, 'tower')) {
      const pos = nums(obj, 'pos', 3, [0, 0, 0]);
      const height = Number(val(obj, 'height', 30)) || 30;
      const baseY = Number(val(obj, 'base-y', 0)) || 0;
      const g = new THREE.CylinderGeometry(0.6, 1.2, height, 8);
      const m = getMat(null, val(obj, 'color', '#8a3a3a'));
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(pos[0], baseY + height / 2, pos[2]);
      mesh.castShadow = true;
      rt.scene.add(mesh);
      const lg = new THREE.SphereGeometry(0.8, 8, 8);
      const lm = new THREE.MeshStandardMaterial({ color: new THREE.Color('#ff4040'), emissive: new THREE.Color('#ff2020'), emissiveIntensity: 2 });
      const lamp = new THREE.Mesh(lg, lm);
      lamp.position.set(pos[0], baseY + height + 0.8, pos[2]);
      rt.scene.add(lamp);
      rt.dispose.push(g, lg, lm);
    }
    // 树木（合并几何以减少 draw call）
    const treeObjs = subAll(objects, 'tree');
    if (treeObjs.length) {
      const trunkG = new THREE.CylinderGeometry(0.18, 0.28, 2.2, 6);
      trunkG.translate(0, 1.1, 0);
      const leafG = new THREE.ConeGeometry(1.5, 4.2, 7);
      leafG.translate(0, 4.0, 0);
      const trunkM = new THREE.MeshStandardMaterial({ color: new THREE.Color('#4a3524'), roughness: 0.95 });
      const leafM = new THREE.MeshStandardMaterial({ color: new THREE.Color('#2e5a34'), roughness: 0.9 });
      const trunks = new THREE.InstancedMesh(trunkG, trunkM, treeObjs.length);
      const leaves = new THREE.InstancedMesh(leafG, leafM, treeObjs.length);
      const m4 = new THREE.Matrix4();
      treeObjs.forEach((t, i) => {
        const pos = nums(t, 'pos', 3, [0, 0, 0]);
        const sc = Number(val(t, 'scale', 1)) || 1;
        m4.makeScale(sc, sc, sc);
        m4.setPosition(pos[0], pos[1], pos[2]);
        trunks.setMatrixAt(i, m4);
        leaves.setMatrixAt(i, m4);
      });
      trunks.castShadow = true; leaves.castShadow = true;
      leaves.receiveShadow = true;
      rt.scene.add(trunks); rt.scene.add(leaves);
      rt.dispose.push(trunkG, leafG, trunkM, leafM);
    }
    const rockObjs = subAll(objects, 'rock');
    if (rockObjs.length) {
      const g = new THREE.DodecahedronGeometry(1, 0);
      const m = new THREE.MeshStandardMaterial({ color: new THREE.Color('#6a6260'), roughness: 0.95 });
      const mesh = new THREE.InstancedMesh(g, m, rockObjs.length);
      const m4 = new THREE.Matrix4();
      rockObjs.forEach((r, i) => {
        const pos = nums(r, 'pos', 3, [0, 0, 0]);
        const sc = Number(val(r, 'scale', 1)) || 1;
        m4.makeScale(sc, sc * 0.7, sc);
        m4.setPosition(pos[0], pos[1] + sc * 0.3, pos[2]);
        mesh.setMatrixAt(i, m4);
      });
      mesh.castShadow = true; mesh.receiveShadow = true;
      rt.scene.add(mesh);
      rt.dispose.push(g, m);
    }
  },

  buildHeli(rt, heli, mats) {
    const partsNode = sub(heli, 'parts');
    if (!partsNode) return;
    const getMat = (id) => mats[id] || new THREE.MeshStandardMaterial({ color: new THREE.Color('#888888') });
    // 先建所有部件组
    for (const p of subAll(partsNode, 'part')) {
      const id = val(p, 'id', 'p' + Object.keys(rt.parts).length);
      const group = new THREE.Group();
      group.name = id;
      const geoNode = sub(p, 'geo');
      let geo = null;
      if (geoNode) {
        const g = geoNode[1];
        const gt = isList(g) ? s(g[0]) : s(g);
        const gd = isList(g) ? g.slice(1).map(x => Number(s(x)) || 0) : [];
        if (gt === 'box') {
          const d = [gd[0] || 1, gd[1] || 1, gd[2] || 1];
          geo = new THREE.BoxGeometry(d[0], d[1], d[2]);
        } else if (gt === 'sphere') {
          geo = new THREE.SphereGeometry(gd[0] || 1, 20, 14);
        } else if (gt === 'cylinder') {
          geo = new THREE.CylinderGeometry(gd[0] || 0.5, gd[0] || 0.5, gd[1] || 1, 16);
        } else if (gt === 'plate') {
          geo = new THREE.PlaneGeometry(gd[0] || 1, gd[1] || 1);
        } else if (gt === 'rotor') {
          // 旋翼：hub + 叶片组
          const blades = gd[0] || 2;
          const radius = gd[1] || 5;
          const width = gd[2] || 0.25;
          geo = new THREE.BufferGeometry();
          const rotorGroup = new THREE.Group();
          const hubG = new THREE.CylinderGeometry(width * 1.6, width * 1.6, 0.18, 10);
          const hubM = getMat(val(p, 'mat', 'dark'));
          const hub = new THREE.Mesh(hubG, hubM);
          rotorGroup.add(hub);
          for (let b = 0; b < blades; b++) {
            const bg = new THREE.BoxGeometry(width, 0.06, radius * 2);
            const bm = getMat(val(p, 'mat', 'dark'));
            const blade = new THREE.Mesh(bg, bm);
            blade.rotation.y = (b / blades) * Math.PI * 2;
            blade.castShadow = true;
            rotorGroup.add(blade);
            rt.dispose.push(bg);
          }
          // 旋翼模糊盘
          const discG = new THREE.CircleGeometry(radius, 32);
          discG.rotateX(-Math.PI / 2);
          const discM = new THREE.MeshBasicMaterial({ color: new THREE.Color('#1a1a20'), transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false });
          const disc = new THREE.Mesh(discG, discM);
          disc.position.y = 0.02;
          rotorGroup.add(disc);
          rt.dispose.push(hubG, discG, discM);
          group.add(rotorGroup);
          rt.rotors[id] = { group: rotorGroup, disc: disc, angle: 0, speed: 0, axis: val(p, 'spin', 'y') };
          geo = null;
        }
      }
      if (geo) {
        const mat = getMat(val(p, 'mat', 'dark'));
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        rt.dispose.push(geo);
      }
      const pos = nums(p, 'pos', 3, [0, 0, 0]);
      group.position.set(pos[0], pos[1], pos[2]);
      const rot = nums(p, 'rot', 3, [0, 0, 0]);
      group.rotation.set(rot[0], rot[1], rot[2]);
      const sc = sub(p, 'scale');
      if (sc) group.scale.set(Number(s(sc[1])) || 1, Number(s(sc[2])) || 1, Number(s(sc[3])) || 1);
      rt.parts[id] = { group, def: p, basePos: [pos[0], pos[1], pos[2]], baseRot: [rot[0], rot[1], rot[2]] };
    }
    // 建立父子层级
    for (const id of Object.keys(rt.parts)) {
      const part = rt.parts[id];
      const parentId = val(part.def, 'parent', null);
      if (parentId && rt.parts[parentId] && parentId !== id) {
        rt.parts[parentId].group.add(part.group);
      } else {
        rt.scene.add(part.group);
      }
    }
    rt.heliRoot = rt.parts['body'] ? rt.parts['body'].group : null;
  },

  // ---------- 状态应用 ----------
  onSceneState(carrierId, sceneId, state) {
    const rt = this.scenes[this.key(carrierId, sceneId)];
    if (!rt || !rt.scene) return;
    rt.state = state;
    this.applyState(rt, state);
  },

  applyState(rt, state) {
    if (!isList(state) || !rt.scene) return;
    // 部件位姿
    const partsNode = sub(state, 'parts');
    if (partsNode) {
      for (const p of subAll(partsNode, 'part')) {
        const id = val(p, 'id', null);
        const part = id && rt.parts[id];
        if (!part) continue;
        const pos = sub(p, 'pos');
        if (pos) part.group.position.set(Number(s(pos[1])) || 0, Number(s(pos[2])) || 0, Number(s(pos[3])) || 0);
        const rot = sub(p, 'rot');
        if (rot) part.group.rotation.set(Number(s(rot[1])) || 0, Number(s(rot[2])) || 0, Number(s(rot[3])) || 0);
        const quat = sub(p, 'quat');
        if (quat) part.group.quaternion.set(Number(s(quat[1])) || 0, Number(s(quat[2])) || 0, Number(s(quat[3])) || 0, Number(s(quat[4])) || 1);
        const vis = val(p, 'visible', null);
        if (vis !== null) part.group.visible = (vis === true || vis === 'true');
        const scl = sub(p, 'scale');
        if (scl) part.group.scale.set(Number(s(scl[1])) || 1, Number(s(scl[2])) || 1, Number(s(scl[3])) || 1);
      }
    }
    // 整机位姿（body 部件的 pos/rot 已包含）；旋翼
    const rotorsNode = sub(state, 'rotors');
    if (rotorsNode) {
      for (const r of subAll(rotorsNode, 'rotor')) {
        const id = val(r, 'id', null);
        const rotor = id && rt.rotors[id];
        if (!rotor) continue;
        const angle = Number(val(r, 'angle', 0)) || 0;
        const speed = Number(val(r, 'speed', 0)) || 0;
        rotor.angle = angle;
        rotor.speed = speed;
        if (rotor.axis === 'x') rotor.group.rotation.x = angle;
        else rotor.group.rotation.y = angle;
        // 转速模糊盘
        const blur = Math.max(0, Math.min(0.55, (speed - 20) / 120));
        rotor.disc.material.opacity = blur;
        rotor.disc.visible = blur > 0.02;
      }
    }
    // 粒子发射器（设备按提交数据确定性展开）
    this.applyEmitters(rt, state);
    // 镜头
    const camNode = sub(state, 'camera');
    if (camNode) {
      const id = val(camNode, 'id', 'follow');
      const cam = rt.cameras[id];
      if (cam) {
        const pos = nums(camNode, 'pos', 3, null);
        const target = nums(camNode, 'target', 3, null);
        if (pos) cam.camera.position.set(pos[0], pos[1], pos[2]);
        if (target) cam.camera.lookAt(target[0], target[1], target[2]);
        cam.pos = pos; cam.target = target;
      }
    }
    // 太阳跟随（阴影范围集中在直升机附近）
    if (rt.sun && rt.heliRoot) {
      const p = rt.heliRoot.position;
      rt.sun.position.set(p.x - 45, p.y + 100, p.z - 35);
      rt.sun.target.position.set(p.x, p.y, p.z);
      rt.sun.target.updateMatrixWorld();
    }
  },

  applyEmitters(rt, state) {
    const emNode = sub(state, 'particles');
    const seen = {};
    if (emNode) {
      for (const e of subAll(emNode, 'emitter')) {
        const id = val(e, 'id', 'e' + Object.keys(seen).length);
        seen[id] = true;
        let em = rt.emitters[id];
        const count = Math.min(400, Number(val(e, 'count', 0)) || 0);
        if (!em) {
          const geo = new THREE.BufferGeometry();
          const positions = new Float32Array(400 * 3);
          geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
          const mat = new THREE.PointsMaterial({ color: new THREE.Color(val(e, 'color', '#888888')), size: Number(val(e, 'size', 1)) || 1, map: particleTexture(), transparent: true, opacity: Number(val(e, 'opacity', 0.75)) || 0.75, depthWrite: false, sizeAttenuation: true, blending: THREE.NormalBlending });
          const points = new THREE.Points(geo, mat);
          points.frustumCulled = false;
          rt.scene.add(points);
          em = rt.emitters[id] = { points, geo, mat, count: 0 };
          rt.dispose.push(geo, mat);
        }
        em.mat.color = new THREE.Color(val(e, 'color', '#888888'));
        em.mat.size = Number(val(e, 'size', 1)) || 1;
        em.mat.opacity = Number(val(e, 'opacity', 0.75)) || 0.75;
        const pos = nums(e, 'pos', 3, [0, 0, 0]);
        const vel = nums(e, 'vel', 3, [0, 1, 0]);
        const spread = Number(val(e, 'spread', 1)) || 1;
        const seed = Number(val(e, 'seed', 1)) || 1;
        const time = Number(val(e, 'time', 0)) || 0;
        const life = Number(val(e, 'life', 2)) || 2;
        const arr = em.geo.attributes.position.array;
        // 确定性展开：粒子位置 = f(seed, index, time)
        let s = (seed >>> 0) || 1;
        const rand = () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
        for (let i = 0; i < 400; i++) {
          if (i < count) {
            const age = ((time * 1.7 + rand() * life) % life) / life;
            const rx = (rand() - 0.5) * spread;
            const rz = (rand() - 0.5) * spread;
            const ry = rand() * spread * 0.6;
            arr[i * 3] = pos[0] + rx + vel[0] * age * life;
            arr[i * 3 + 1] = pos[1] + ry + vel[1] * age * life;
            arr[i * 3 + 2] = pos[2] + rz + vel[2] * age * life;
          } else {
            arr[i * 3 + 1] = -9999;
          }
        }
        em.geo.attributes.position.needsUpdate = true;
        em.geo.setDrawRange(0, count);
        em.points.visible = count > 0;
      }
    }
    // 隐藏不再提交的发射器
    for (const id of Object.keys(rt.emitters)) {
      if (!seen[id]) rt.emitters[id].points.visible = false;
    }
  },

  onSceneView(carrierId, sceneId, viewId, camData) {
    const rt = this.scenes[this.key(carrierId, sceneId)];
    if (!rt) return;
    rt.views[viewId] = camData;
    //自由镜头数据：pos/target
    if (isList(camData)) {
      const cam = rt.cameras[val(camData, 'id', 'free')] || rt.cameras['free'];
      if (cam) {
        const pos = nums(camData, 'pos', 3, null);
        const target = nums(camData, 'target', 3, null);
        if (pos) { cam.camera.position.set(pos[0], pos[1], pos[2]); cam.pos = pos; }
        if (target) { cam.camera.lookAt(target[0], target[1], target[2]); cam.target = target; }
        cam.viewId = viewId;
      }
    }
  },

  onSceneDelete(carrierId, sceneId) {
    const key = this.key(carrierId, sceneId);
    const rt = this.scenes[key];
    if (rt) this.disposeRT(rt);
    delete this.scenes[key];
  },

  disposeRT(rt) {
    if (rt.scene) {
      rt.scene.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
          else o.material.dispose();
        }
      });
    }
    for (const d of rt.dispose || []) { try { d.dispose && d.dispose(); } catch (e) {} }
  },

  rebuildAll() {
    // 上下文恢复：从保存的提交数据重建所有场景
    const saved = [];
    for (const key of Object.keys(this.scenes)) {
      const rt = this.scenes[key];
      saved.push({ carrierId: rt.carrierId, sceneId: rt.sceneId, resource: rt.resource, state: rt.state, views: rt.views });
    }
    this.scenes = {};
    try {
      this.renderer.dispose();
    } catch (e) {}
    this.renderer = null;
    if (!this.init()) return;
    for (const s of saved) {
      this.onSceneLoad(s.carrierId, s.sceneId, s.resource);
      if (s.state) this.onSceneState(s.carrierId, s.sceneId, s.state);
      for (const vid of Object.keys(s.views || {})) this.onSceneView(s.carrierId, s.sceneId, vid, s.views[vid]);
    }
  },

  // ---------- 渲染到 2D 上下文 ----------
  renderInto(ctx2d, carrierId, sceneId, viewId, x, y, w, h, projViewId) {
    if (!this.renderer || this.lost) return false;
    const rt = this.scenes[this.key(carrierId, sceneId)];
    if (!rt || !rt.scene) return false;
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
    // 选择镜头
    let camEntry = null;
    const viewData = rt.views[viewId] || rt.views[projViewId];
    let camId = 'follow';
    if (isList(viewData)) camId = val(viewData, 'id', 'follow');
    else if (typeof viewData === 'string') camId = viewData;
    camEntry = rt.cameras[camId] || rt.cameras['follow'] || rt.cameras['free'];
    if (!camEntry) return false;
    const cam = camEntry.camera;
    // ফলো镜头：跟随直升机
    if (camId === 'follow' && rt.heliRoot && !camEntry.pos) {
      const p = rt.heliRoot.position;
      const def = camEntry.def;
      const dist = def ? (Number(val(def, 'distance', 16)) || 16) : 16;
      const height = def ? (Number(val(def, 'height', 6)) || 6) : 6;
      cam.position.set(p.x + dist * 0.7, p.y + height, p.z + dist * 0.7);
      cam.lookAt(p.x, p.y + 1.5, p.z);
    }
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setSize(Math.floor(w * dpr), Math.floor(h * dpr), false);
    this.renderer.render(rt.scene, cam);
    try {
      ctx2d.drawImage(this.renderer.domElement, x, y, w, h);
      return true;
    } catch (e) {
      return false;
    }
  }
};

// 自动初始化
if (typeof window !== 'undefined') {
  window.Display3D = Display3D;
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(() => Display3D.init(), 0);
  } else {
    window.addEventListener('DOMContentLoaded', () => Display3D.init());
  }
}
