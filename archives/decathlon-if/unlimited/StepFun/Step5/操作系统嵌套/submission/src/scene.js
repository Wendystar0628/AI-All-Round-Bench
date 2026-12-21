import * as THREE from '../node_modules/three/build/three.module.js';
import { DEFAULT_SCENE } from './fixtures.js';
import { clamp, clone } from './utils.js';

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}

function textPlane(text, color = '#ffd166', background = null, width = 2.4, height = 1.1) {
  const texture = canvasTexture(512, 256, (ctx, w, h) => {
    if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, w, h); }
    ctx.fillStyle = color; ctx.font = '900 190px "Arial Black", "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, w / 2, h / 2 + 8);
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: .55, metalness: .05, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  return mesh;
}

export class SceneEngine {
  constructor(host) {
    this.host = host;
    this.renderer = null;
    this.entries = new Map();
    this.lost = false;
    this.ensureRenderer();
    this.timer = setInterval(() => this.renderVisible(), 40);
  }
  ensureRenderer() {
    if (this.renderer) return;
    const canvas = document.createElement('canvas');
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    } catch (e) {
      this.host?.toast?.(null, 'WebGL 2 初始化失败，请确认显卡驱动可用', 'bad'); return;
    }
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.renderer = null; this.entries.clear(); this.ensureRenderer(); });
  }
  terrainHeight(x, z, scene) {
    const amp = scene?.terrain?.amplitude ?? 2.2;
    return Math.sin(x * .075) * amp * .55 + Math.cos(z * .09) * amp * .35 + Math.sin((x + z) * .045) * amp * .3 - .8;
  }
  build(win) {
    const config = win.data.scene || DEFAULT_SCENE;
    const signature = JSON.stringify(config);
    const old = this.entries.get(win.id);
    if (old?.signature === signature) return old;
    if (old) this.disposeEntry(old);
    const scene = new THREE.Scene();
    const env = config.environment || {};
    scene.background = new THREE.Color(env.sky || '#9aacc5');
    scene.fog = new THREE.FogExp2(env.fog || '#9aacc5', env.fogDensity ?? .0065);
    const camera = new THREE.PerspectiveCamera(config.camera?.fov || 43, 1, config.camera?.near || .1, config.camera?.far || 280);
    const hemi = new THREE.HemisphereLight('#cfe3ff', '#4b4737', env.hemisphere ?? 2.1); scene.add(hemi);
    const sun = new THREE.DirectionalLight(env.sun || '#ffd7a3', env.sunIntensity ?? 3.4); sun.position.set(-32, 48, 24); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.left = -55; sun.shadow.camera.right = 55; sun.shadow.camera.top = 55; sun.shadow.camera.bottom = -55; sun.shadow.camera.near = 1; sun.shadow.camera.far = 130; sun.shadow.bias = -.0004; sun.shadow.normalBias = .03; scene.add(sun);
    const fill = new THREE.DirectionalLight('#8ea9ff', .7); fill.position.set(30, 16, -28); scene.add(fill);

    const size = config.terrain?.size || 120;
    const terrainGeo = new THREE.PlaneGeometry(size, size, 64, 64); terrainGeo.rotateX(-Math.PI / 2);
    const pos = terrainGeo.attributes.position;
    const colors = [];
    const c1 = new THREE.Color('#526b45'), c2 = new THREE.Color('#79875a');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i); const y = this.terrainHeight(x, z, config); pos.setY(i, y);
      const mix = clamp(.5 + Math.sin(x * .31 + z * .17) * .25 + Math.cos(z * .23) * .2, 0, 1);
      const c = c1.clone().lerp(c2, mix); colors.push(c.r, c.g, c.b);
    }
    terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); terrainGeo.computeVertexNormals();
    const terrain = new THREE.Mesh(terrainGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .96, metalness: 0 })); terrain.receiveShadow = true; terrain.userData.part = '起伏地形'; scene.add(terrain);

    for (const pad of config.pads || []) {
      const group = new THREE.Group(); const y = this.terrainHeight(pad.x, pad.z, config) + .12;
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(pad.radius, pad.radius, .28, 48), new THREE.MeshStandardMaterial({ color: '#3e4854', roughness: .82, metalness: .15 })); disc.position.set(pad.x, y, pad.z); disc.receiveShadow = true; disc.castShadow = true; disc.userData.part = pad.name; group.add(disc);
      const ring = new THREE.Mesh(new THREE.RingGeometry(pad.radius * .72, pad.radius * .78, 48), new THREE.MeshStandardMaterial({ color: '#ffd166', roughness: .7, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.set(pad.x, y + .16, pad.z); group.add(ring);
      const hTex = canvasTexture(256, 256, (ctx, w, h) => { ctx.strokeStyle = '#f4f1df'; ctx.lineWidth = 24; ctx.beginPath(); ctx.moveTo(65, 70); ctx.lineTo(65, 186); ctx.moveTo(191, 70); ctx.lineTo(191, 186); ctx.moveTo(65, 128); ctx.lineTo(191, 128); ctx.stroke(); });
      const h = new THREE.Mesh(new THREE.PlaneGeometry(pad.radius * 1.1, pad.radius * 1.1), new THREE.MeshStandardMaterial({ map: hTex, transparent: true, roughness: .8, depthWrite: false })); h.rotation.x = -Math.PI / 2; h.position.set(pad.x, y + .17, pad.z); group.add(h); scene.add(group);
    }

    for (const ob of config.obstacles || []) {
      const y = this.terrainHeight(ob.x, ob.z, config);
      if (ob.type === 'tower') {
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(.55, .9, ob.h, 10), new THREE.MeshStandardMaterial({ color: ob.color || '#9b735d', roughness: .72, metalness: .25 })); tower.position.set(ob.x, y + ob.h / 2, ob.z); tower.castShadow = tower.receiveShadow = true; tower.userData.part = '通信塔'; scene.add(tower);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(.28, 10, 8), new THREE.MeshStandardMaterial({ color: '#ff5b68', emissive: '#ff293e', emissiveIntensity: 2 })); beacon.position.set(ob.x, y + ob.h + .3, ob.z); scene.add(beacon);
      } else {
        const building = new THREE.Mesh(new THREE.BoxGeometry(ob.w, ob.h, ob.d), new THREE.MeshStandardMaterial({ color: ob.color || '#6d7d91', roughness: .78, metalness: .08 })); building.position.set(ob.x, y + ob.h / 2, ob.z); building.castShadow = building.receiveShadow = true; building.userData.part = '机库建筑'; scene.add(building);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(ob.w + .4, .25, ob.d + .4), new THREE.MeshStandardMaterial({ color: '#39475b', roughness: .9 })); roof.position.set(ob.x, y + ob.h + .12, ob.z); roof.castShadow = true; scene.add(roof);
        for (let i = 0; i < 3; i++) { const windowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, .8), new THREE.MeshStandardMaterial({ color: '#ffd997', emissive: '#ffbd66', emissiveIntensity: .45 })); windowMesh.position.set(ob.x - ob.w * .3 + i * ob.w * .3, y + ob.h * .58, ob.z + ob.d / 2 + .01); scene.add(windowMesh); }
      }
    }

    const treeCount = Math.max(0, Number(env.treeCount ?? 86));
    const trunkGeo = new THREE.CylinderGeometry(.16, .24, 2.2, 6);
    const crownGeo = new THREE.ConeGeometry(1.35, 4.2, 8);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: '#5a4635', roughness: 1 }), treeCount);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: '#274c38', roughness: .95 }), treeCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < treeCount; i++) {
      const angle = i * 2.39996 + (env.seed || 0) * .01;
      const radius = 26 + (i % 17) * 2.1;
      const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius, y = this.terrainHeight(x, z, config);
      const scale = .75 + (i % 5) * .12;
      dummy.position.set(x, y + 1.1 * scale, z); dummy.scale.setScalar(scale); dummy.rotation.y = angle; dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.y = y + 3.2 * scale; dummy.updateMatrix(); crowns.setMatrixAt(i, dummy.matrix);
    }
    trunks.castShadow = crowns.castShadow = true; trunks.receiveShadow = crowns.receiveShadow = true; scene.add(trunks, crowns);

    const grassCount = Math.max(0, Number(env.grassCount ?? 220));
    const grass = new THREE.InstancedMesh(new THREE.ConeGeometry(.09, .7, 3), new THREE.MeshStandardMaterial({ color: '#7d8e56', roughness: 1 }), grassCount);
    const grassData = [];
    for (let i = 0; i < grassCount; i++) {
      const x = Math.sin(i * 12.9898) * 48, z = Math.cos(i * 7.233) * 48, y = this.terrainHeight(x, z, config);
      const scaleY = .7 + (i % 4) * .16;
      grassData.push({ x, y, z, scaleY, rotation: i });
      dummy.position.set(x, y + .28, z); dummy.scale.set(1, scaleY, 1); dummy.rotation.set(0, i, 0); dummy.updateMatrix(); grass.setMatrixAt(i, dummy.matrix);
    }
    scene.add(grass);

    const heli = this.buildModel(config); scene.add(heli.group);
    const particles = this.buildParticles(); scene.add(particles.group);
    const entry = { signature, scene, camera, config, heli, particles, sun, terrain, grass, grassData, grassDummy: dummy };
    this.entries.set(win.id, entry); return entry;
  }
  buildModel(config) {
    const group = new THREE.Group(); const parts = new Map();
    const model = config.model || {};
    const palette = {
      body: { color: config.helicopter?.body || '#6f46d8', roughness: .34, metalness: .32 },
      accent: { color: config.helicopter?.accent || '#ffd166', roughness: .4, metalness: .18 },
      dark: { color: '#1a2230', roughness: .55, metalness: .5 },
      glass: { color: config.helicopter?.glass || '#16324a', roughness: .12, metalness: .25, transparent: true, opacity: .82, clearcoat: 1 },
      blade: { color: '#252d3b', roughness: .48, metalness: .35 }
    };
    const materials = {};
    for (const [name, spec] of Object.entries(palette)) {
      materials[name] = name === 'glass' ? new THREE.MeshPhysicalMaterial(spec) : new THREE.MeshStandardMaterial(spec);
    }
    const materialFor = (spec) => {
      if (typeof spec === 'string' && materials[spec]) return materials[spec];
      const value = spec && typeof spec === 'object' ? spec : { color: '#8b7bff' };
      return value.clearcoat || value.transparent ? new THREE.MeshPhysicalMaterial(value) : new THREE.MeshStandardMaterial(value);
    };
    const geometryFor = (part) => {
      const s = part.shape || 'box';
      if (s === 'sphere') return new THREE.SphereGeometry(part.radius || 1, part.segments || 20, part.rings || 14);
      if (s === 'capsule') return new THREE.CapsuleGeometry(part.radius || .5, part.length || 1, part.capSegments || 8, part.radialSegments || 18);
      if (s === 'cylinder') return new THREE.CylinderGeometry(part.radiusTop ?? part.radius ?? .5, part.radiusBottom ?? part.radius ?? .5, part.height || 1, part.segments || 12);
      if (s === 'cone') return new THREE.ConeGeometry(part.radius || 1, part.height || 2, part.segments || 8);
      return new THREE.BoxGeometry(...(part.size || [1, 1, 1]));
    };
    const definitions = model.parts?.length ? model.parts : [config.object || { name: '场景物体', shape: 'box', size: [2, 2, 2], position: [0, 2, 0], material: { color: '#8b7bff', roughness: .5 } }];
    for (const part of definitions) {
      const mesh = new THREE.Mesh(geometryFor(part), materialFor(part.material));
      mesh.position.fromArray(part.position || [0, 0, 0]);
      if (part.rotation) mesh.rotation.set(...part.rotation);
      if (part.scale) mesh.scale.fromArray(part.scale);
      mesh.castShadow = part.castShadow !== false; mesh.receiveShadow = part.receiveShadow !== false; mesh.userData.part = part.name || '模型部件';
      group.add(mesh); parts.set(part.name || '模型部件', mesh);
    }
    for (const decal of model.decals || []) {
      const mesh = textPlane(decal.text || config.helicopter?.number || '24', decal.color || config.helicopter?.accent || '#ffd166', null, decal.size?.[0] || 1.7, decal.size?.[1] || .82);
      mesh.position.fromArray(decal.position || [0, 0, 0]); if (decal.rotation) mesh.rotation.set(...decal.rotation);
      mesh.userData.part = decal.name || '机身编号'; group.add(mesh); parts.set(decal.name || '机身编号', mesh);
    }
    const rotor = new THREE.Group(); const tailRotor = new THREE.Group(); let rotorBlur = null;
    for (const [kind, spec] of Object.entries(model.rotors || {})) {
      const target = kind === 'tail' ? tailRotor : rotor;
      target.position.fromArray(spec.position || [0, 0, 0]); group.add(target);
      const count = Math.max(1, Number(spec.blades) || 2); const radius = spec.radius || config.helicopter?.rotorRadius || 6.2;
      for (let i = 0; i < count; i++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(...(spec.bladeSize || [.24, .035, radius * .92])), materialFor(spec.material || 'blade'));
        const angle = i * Math.PI * 2 / count;
        if ((spec.axis || (kind === 'tail' ? 'x' : 'y')) === 'x') { blade.position.y = radius * .46; blade.rotation.x = angle; }
        else { blade.position.z = radius * .46; blade.rotation.y = angle; }
        blade.castShadow = true; blade.userData.part = kind === 'tail' ? '尾旋翼' : '主旋翼'; target.add(blade); parts.set(blade.userData.part, blade);
      }
      if (kind !== 'tail') {
        rotorBlur = new THREE.Mesh(new THREE.CircleGeometry(radius, 48), new THREE.MeshBasicMaterial({ color: '#b8c6d8', transparent: true, opacity: .08, side: THREE.DoubleSide, depthWrite: false }));
        rotorBlur.rotation.x = -Math.PI / 2; rotorBlur.position.set(target.position.x, target.position.y + .01, target.position.z); group.add(rotorBlur);
      }
    }
    if (!model.rotors?.main) { rotorBlur = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); rotorBlur.rotation.x = -Math.PI / 2; group.add(rotorBlur); }
    group.scale.setScalar(config.helicopter?.scale || model.scale || 1);
    return { group, parts, rotor, tailRotor, rotorBlur, bodyMat: materials.body, accentMat: materials.accent, materials };
  }
  buildParticles() {
    const group = new THREE.Group(); const smoke = [], fire = [], debris = [], dust = [];
    const smokeMat = new THREE.MeshStandardMaterial({ color: '#3c3c42', roughness: 1, transparent: true, opacity: .56, depthWrite: false });
    for (let i = 0; i < 42; i++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(.6 + (i % 4) * .18, 1), smokeMat.clone()); m.visible = false; group.add(m); smoke.push(m); }
    const fireMat = new THREE.MeshBasicMaterial({ color: '#ff8a24', transparent: true, opacity: .9, depthWrite: false });
    for (let i = 0; i < 22; i++) { const m = new THREE.Mesh(new THREE.ConeGeometry(.25 + (i % 3) * .12, 1.4, 7), fireMat.clone()); m.visible = false; group.add(m); fire.push(m); }
    const debrisMat = new THREE.MeshStandardMaterial({ color: '#6f46d8', roughness: .45, metalness: .3 });
    for (let i = 0; i < 20; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(.12 + (i % 4) * .09, .08, .18 + (i % 3) * .12), debrisMat.clone()); m.visible = false; m.castShadow = true; group.add(m); debris.push(m); }
    const dustMat = new THREE.MeshBasicMaterial({ color: '#c7b28b', transparent: true, opacity: .22, depthWrite: false });
    for (let i = 0; i < 34; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(.35 + (i % 3) * .16, 8, 6), dustMat.clone()); m.visible = false; group.add(m); dust.push(m); }
    return { group, smoke, fire, debris, dust };
  }
  updateEntry(entry, win, frame) {
    const { heli, particles, config } = entry;
    const f = frame || win.data.frame || { pos: { x: -18, y: 2.1, z: 8 }, rot: { pitch: 0, roll: 0, yaw: .4 }, rotor: 0, crashed: false, damage: 0 };
    heli.group.position.set(f.pos.x, f.pos.y, f.pos.z);
    heli.group.rotation.set(f.rot.pitch, f.rot.yaw, f.rot.roll, 'YXZ');
    heli.rotor.rotation.y = (f.t || 0) * f.rotor * .55;
    heli.tailRotor.rotation.x = (f.t || 0) * f.rotor * 1.2;
    heli.rotorBlur.material.opacity = clamp((f.rotor - 8) / 40, 0, .13);
    heli.bodyMat.color.set(config.helicopter?.body || '#6f46d8').multiplyScalar(1 - (f.damage || 0) * .48);
    heli.accentMat.color.set(config.helicopter?.accent || '#ffd166').multiplyScalar(1 - (f.damage || 0) * .35);
    const t = f.t ?? win.data.frameTime ?? 0;
    const et = win.data.effectsTime ?? t;
    const crashAge = f.crashed ? Math.max(0, et - (f.crashTime ?? et)) : -1;
    const warning = !!f.warning;
    for (let i = 0; i < particles.smoke.length; i++) {
      const p = particles.smoke[i]; const active = crashAge >= 0 || warning;
      p.visible = active;
      if (!active) continue;
      const age = crashAge >= 0 ? crashAge : (et % .6);
      const seed = i * 1.731; const r = age * (1.1 + (i % 4) * .22);
      p.position.set((f.impact?.x ?? f.pos.x) + Math.sin(seed) * r, (f.impact?.y ?? f.pos.y) + .5 + age * (1.4 + (i % 3) * .35), (f.impact?.z ?? f.pos.z) + Math.cos(seed) * r);
      p.scale.setScalar(.5 + age * .8 + (i % 3) * .15); p.material.opacity = clamp(.58 - age * .035, .08, .58); p.rotation.y = seed + age;
    }
    for (let i = 0; i < particles.fire.length; i++) {
      const p = particles.fire[i]; p.visible = crashAge >= 0 && crashAge < 5.5;
      if (!p.visible) continue;
      const flicker = .6 + .4 * Math.sin(et * 18 + i * 2.1); const age = crashAge;
      p.position.set((f.impact?.x ?? f.pos.x) + Math.sin(i * 2.4) * .7, (f.impact?.y ?? f.pos.y) + .4 + (i % 5) * .25, (f.impact?.z ?? f.pos.z) + Math.cos(i * 1.7) * .7);
      p.scale.set(flicker, .7 + age * .25, flicker); p.material.opacity = clamp(.95 - age * .13, 0, .95);
    }
    for (let i = 0; i < particles.debris.length; i++) {
      const p = particles.debris[i]; p.visible = crashAge >= 0;
      if (!p.visible) continue;
      const seed = i * 2.399; const speed = 2.5 + (i % 6) * .75; const age = crashAge;
      const x = (f.impact?.x ?? f.pos.x) + Math.cos(seed) * speed * age;
      const z = (f.impact?.z ?? f.pos.z) + Math.sin(seed) * speed * age;
      const ground = this.terrainHeight(x, z, config) + .15;
      const y = Math.max(ground, (f.impact?.y ?? f.pos.y) + (3 + (i % 4)) * age - 4.9 * age * age);
      p.position.set(x, y, z); p.rotation.set(seed + age * (2 + i % 3), seed * .7 + age * 3, age * 4); p.material.color.set(i % 3 === 0 ? '#ffd166' : i % 3 === 1 ? '#6f46d8' : '#2a3342');
    }
    const altitude = Math.max(0, f.pos.y - this.terrainHeight(f.pos.x, f.pos.z, config));
    if (entry.grass) {
      const downwash = f.rotor > 7 && altitude < 10 && !f.crashed;
      for (let i = 0; i < entry.grassData.length; i++) {
        const g = entry.grassData[i]; const distance = Math.hypot(g.x - f.pos.x, g.z - f.pos.z);
        const strength = downwash ? clamp(1 - distance / 9, 0, 1) * clamp(1 - altitude / 12, 0, 1) : 0;
        const dummy = entry.grassDummy;
        dummy.position.set(g.x, g.y + .28 * (1 - strength * .55), g.z);
        dummy.scale.set(1, g.scaleY * (1 - strength * .68), 1);
        dummy.rotation.set(strength * .9, g.rotation, strength * .45);
        dummy.updateMatrix(); entry.grass.setMatrixAt(i, dummy.matrix);
      }
      entry.grass.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < particles.dust.length; i++) {
      const p = particles.dust[i]; p.visible = f.rotor > 7 && altitude < 10 && !f.crashed;
      if (!p.visible) continue;
      const phase = (et * (.8 + (i % 3) * .18) + i * .17) % 1; const angle = i * 2.399;
      const radius = 1.5 + phase * (5 + altitude * .3);
      p.position.set(f.pos.x + Math.cos(angle) * radius, this.terrainHeight(f.pos.x, f.pos.z) + .25 + phase * .5, f.pos.z + Math.sin(angle) * radius);
      p.scale.setScalar(.5 + phase * 1.8); p.material.opacity = (1 - phase) * .2 * clamp(1 - altitude / 12, 0, 1);
    }
  }
  cameraFor(win, entry, aspect) {
    const d = win.data, f = d.frame || { pos: { x: -18, y: 2, z: 8 }, rot: { yaw: 0 } };
    const camera = entry.camera; camera.aspect = aspect; camera.fov = d.scene?.camera?.fov || 43;
    const mode = d.cameraMode || 'show';
    if (mode === 'orbit') {
      const o = d.cameraOrbit || { theta: .72, phi: 1.08, radius: 22 };
      const target = new THREE.Vector3(f.pos.x, f.pos.y + 1, f.pos.z);
      camera.position.set(target.x + o.radius * Math.sin(o.phi) * Math.sin(o.theta), target.y + o.radius * Math.cos(o.phi), target.z + o.radius * Math.sin(o.phi) * Math.cos(o.theta));
      camera.lookAt(target);
    } else if (mode === 'follow') {
      const yaw = f.rot?.yaw || 0;
      camera.position.set(f.pos.x - Math.sin(yaw) * 15 + 5, f.pos.y + 6.5, f.pos.z - Math.cos(yaw) * 15);
      camera.lookAt(f.pos.x, f.pos.y + .8, f.pos.z);
    } else {
      const crashAge = f.crashed ? Math.max(0, (f.t || 0) - (f.crashTime || f.t || 0)) : 0;
      const distance = 20 + Math.min(7, crashAge * .8);
      camera.position.set(f.pos.x + distance * .58, f.pos.y + 8.2 + crashAge * .25, f.pos.z + distance * .82);
      camera.lookAt(f.pos.x, f.pos.y + .4, f.pos.z);
    }
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(); return camera;
  }
  render(canvas, win) {
    if (!this.renderer || this.lost) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const width = Math.max(8, Math.round(rect.width * dpr)), height = Math.max(8, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const entry = this.build(win);
    if (!win.data.frame) win.data.frame = win.systemRef?.samplePlayer ? win.systemRef.samplePlayer(win) : null;
    this.updateEntry(entry, win, win.data.frame);
    const camera = this.cameraFor(win, entry, width / height);
    this.renderer.setSize(width, height, false);
    this.renderer.render(entry.scene, camera);
    const ctx = canvas.getContext('2d');
    if (ctx) { ctx.clearRect(0, 0, width, height); ctx.drawImage(this.renderer.domElement, 0, 0, width, height); }
  }
  renderVisible() {
    if (!this.renderer || this.lost) return;
    for (const canvas of document.querySelectorAll('canvas[data-player-window]')) {
      const system = this.host?.systems?.get(canvas.dataset.sourceSystemId || canvas.dataset.systemId);
      const win = system?.windows?.get(canvas.dataset.playerWindow);
      const ownerNode = canvas.closest('.app-window');
      const ownerSystem = this.host?.systems?.get(ownerNode?.dataset.systemId);
      const ownerWin = ownerSystem?.windows?.get(ownerNode?.dataset.windowId);
      if (!win || (ownerWin && ownerWin.minimized)) continue;
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8) continue;
      this.render(canvas, win);
    }
  }
  pick(win, canvas, clientX, clientY) {
    if (!this.renderer) return null;
    const entry = this.build(win), rect = canvas.getBoundingClientRect();
    const camera = this.cameraFor(win, entry, rect.width / Math.max(1, rect.height));
    const pointer = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const raycaster = new THREE.Raycaster(); raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(entry.scene.children, true);
    for (const hit of hits) {
      const part = hit.object.userData.part;
      if (part) return { part, point: { x: hit.point.x, y: hit.point.y, z: hit.point.z }, damage: win.data.frame?.damage || 0 };
    }
    const ground = hits.find((h) => h.object === entry.terrain);
    return ground ? { part: '地面', point: { x: ground.point.x, y: ground.point.y, z: ground.point.z }, damage: 0 } : null;
  }
  release(id) { const entry = this.entries.get(id); if (entry) { this.disposeEntry(entry); this.entries.delete(id); } }
  disposeEntry(entry) {
    entry.scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) { if (m.map) m.map.dispose(); m.dispose(); }
    });
  }
}
