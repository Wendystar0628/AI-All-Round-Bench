// High-craft Three.js 3D diorama renderer for 《网络安全攻防战》
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TILE_SIZE, PLATFORM_HEIGHT, FLY_HEIGHT, TOWER_DEFS } from './constants.js';
import { keyOf, isWalkableTerrain } from './pathfinding.js';
import { tileToWorld } from './engine.js';
import { createTextureLibrary } from './textures.js';
import { buildTowerModel, buildEnemyModel, buildIsolatorModel } from './models.js';

function makeBadgeSprite(text, bgColor, borderColor, textColor = '#f8fafc', scaleX = 2.6, scaleY = 0.72, depthTest = false) {
  const font = 'bold 28px "HarmonyOS Sans SC", "MiSans", "Microsoft YaHei UI", sans-serif';
  const measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = font;
  const tw = measureCtx.measureText(text).width;
  const cw = Math.min(480, Math.max(256, Math.ceil(tw + 44)));
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = 72;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, cw, 72);
  ctx.fillStyle = bgColor;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(6, 6, cw - 12, 60, 14);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = textColor;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cw / 2, 37, cw - 30);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest }));
  sp.scale.set(scaleX * (cw / 256), scaleY, 1);
  sp.userData.baseScaleX = sp.scale.x;
  sp.userData.baseScaleY = sp.scale.y;
  sp.renderOrder = depthTest ? 5 : 20;
  return sp;
}

function createHpBarGroup(width = 1.35) {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(width, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x0b1220, transparent: true, opacity: 0.88, depthTest: false })
  );
  const fg = new THREE.Mesh(
    new THREE.PlaneGeometry(width - 0.06, 0.10),
    new THREE.MeshBasicMaterial({ color: 0x22c55e, depthTest: false })
  );
  fg.position.z = 0.004;
  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(width - 0.06, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false })
  );
  sh.position.set(0, 0.11, 0.005);
  sh.visible = false;
  g.add(bg, fg, sh);
  g.renderOrder = 15;
  g.userData = { fg, sh, maxW: width - 0.06 };
  return g;
}

function updateHpBar(barGroup, camera, hpPct, shieldPct = 0, isEnemy = false) {
  barGroup.quaternion.copy(camera.quaternion);
  const { fg, sh, maxW } = barGroup.userData;
  const pct = Math.max(0, Math.min(1, hpPct));
  fg.scale.x = Math.max(0.001, pct);
  fg.position.x = -(1 - pct) * maxW * 0.5;
  if (isEnemy) {
    fg.material.color.setHex(pct > 0.5 ? 0xf97316 : 0xef4444);
  } else {
    fg.material.color.setHex(pct > 0.55 ? 0x34d399 : (pct > 0.28 ? 0xfbbf24 : 0xf43f5e));
  }
  if (shieldPct > 0.01) {
    const sp = Math.min(1, shieldPct);
    sh.visible = true;
    sh.scale.x = sp;
    sh.position.x = -(1 - sp) * maxW * 0.5;
  } else {
    sh.visible = false;
  }
}

export class SceneRenderer {
  constructor(canvas, container) {
    this.canvas = canvas;
    this.container = container;
    this.textures = createTextureLibrary();

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // ensures crisp headless screenshots!
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;

    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.5, 280);

    // Post-processing with subtle tuned bloom (surgical glow ONLY on bright energy cores)
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1280, 720), 0.14, 0.28, 0.94);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    // Camera spherical orbit state (Blender style)
    this.cam = {
      yaw: 0.0,
      pitch: 0.88,
      distance: 35.0,
      targetX: 0,
      targetZ: 0.3,
    };
    this.camGoal = { ...this.cam };
    this.shake = 0;

    // Groups
    this.mapGroup = new THREE.Group();
    this.envGroup = new THREE.Group();
    this.routeGroup = new THREE.Group();
    this.previewGroup = new THREE.Group();
    this.entityGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.scene.add(this.envGroup, this.mapGroup, this.routeGroup, this.previewGroup, this.entityGroup, this.fxGroup);

    // Lights
    this.hemiLight = new THREE.HemisphereLight(0xb4d2ec, 0x0f172a, 0.85);
    this.sunLight = new THREE.DirectionalLight(0xf4f8ff, 2.35);
    this.sunLight.position.set(18, 30, 16);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.left = -26;
    this.sunLight.shadow.camera.right = 26;
    this.sunLight.shadow.camera.top = 20;
    this.sunLight.shadow.camera.bottom = -20;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 75;
    this.sunLight.shadow.bias = -0.0006;
    this.fillLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    this.fillLight.position.set(-22, 14, -18);
    this.scene.add(this.hemiLight, this.sunLight, this.fillLight);

    // Caches
    this.currentMapId = null;
    this.mapRef = null;
    this.tileMeshes = [];
    this.nodeVisuals = new Map();
    this.exitCores = [];
    this.entryBadges = new Map();
    this.riverMesh = null;
    this.riverPackets = [];
    this.ambientStreams = [];
    this.normalPackets = [];
    this.chasmRings = [];
    this.craneTrolley = null;
    this.towerMeshes = new Map();
    this.isolatorMeshes = new Map();
    this.enemyMeshes = new Map();
    this.dyingEffects = [];
    this.projMeshes = new Map();
    this.tempLinkMeshes = new Map();
    this.telegraphMeshes = new Map();
    this.activeBeams = [];
    this.particles = [];
    this.rings = [];
    this.sealedMarkers = [];
    this.lastSealedKey = '';
    this.normalPackets = [];
    this.lastRouteVersion = -1;
    this.lastPreviewKey = '';
    this.visualTime = 0;

    // Reusable raycaster & ground plane
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.platformPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PLATFORM_HEIGHT);

    // Hover & selection highlight mesh
    this.hoverMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 1.0, 4),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false })
    );
    this.hoverMesh.rotation.x = -Math.PI / 2;
    this.hoverMesh.rotation.z = Math.PI / 4;
    this.hoverMesh.visible = false;
    this.previewGroup.add(this.hoverMesh);

    this.selectMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.06, 32),
      new THREE.MeshBasicMaterial({ color: 0x2ee6d6, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthWrite: false })
    );
    this.selectMesh.rotation.x = -Math.PI / 2;
    this.selectMesh.visible = false;
    this.previewGroup.add(this.selectMesh);

    this.rangeMesh = new THREE.Mesh(
      new THREE.CircleGeometry(1, 48),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })
    );
    this.rangeMesh.rotation.x = -Math.PI / 2;
    this.rangeMesh.visible = false;
    this.rangeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.96, 1.0, 64),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    this.rangeRing.rotation.x = -Math.PI / 2;
    this.rangeRing.visible = false;
    this.previewGroup.add(this.rangeMesh, this.rangeRing);

    this.sectorMesh = null;
    this.lastSectorKey = '';

    this.resize();
  }

  resize() {
    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w, h);
  }

  clearGroup(grp) {
    while (grp.children.length > 0) {
      grp.remove(grp.children[0]);
    }
  }

  loadMap(map) {
    this.currentMapId = map.id;
    this.mapRef = map;
    this.clearGroup(this.mapGroup);
    this.clearGroup(this.envGroup);
    this.clearGroup(this.routeGroup);
    this.clearEntityCaches();
    this.tileMeshes = [];
    this.nodeVisuals.clear();
    this.exitCores = [];
    this.entryBadges = new Map();
    this.riverMesh = null;
    this.riverPackets = [];
    this.ambientStreams = [];
    this.normalPackets = [];
    this.chasmRings = [];
    this.craneTrolley = null;
    this.lastRouteVersion = -1;
    this.lastPreviewKey = '';
    this.lastSealedKey = '';
    this.visualTime = 0;
    this.shake = 0;
    if (this.textures.riverMap) this.textures.riverMap.offset.x = 0;
    if (this.textures.protocolGrid) this.textures.protocolGrid.offset.x = 0;
    this.hoverMesh.visible = false;
    this.selectMesh.visible = false;
    this.rangeMesh.visible = false;
    this.rangeRing.visible = false;
    if (this.sectorMesh) this.sectorMesh.visible = false;

    const pal = map.palette;
    this.scene.background = new THREE.Color(pal.skyTop);
    this.scene.fog = new THREE.FogExp2(pal.fog, 0.0085);
    this.hemiLight.color.set(pal.ambient);
    this.sunLight.color.set(pal.sun);
    this.sunLight.intensity = pal.sunIntensity;
    this.fillLight.color.set(pal.fill);
    this.fillLight.intensity = pal.fillIntensity;

    // Sky gradient dome
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(pal.skyTop) },
        bottomColor: { value: new THREE.Color(pal.skyBottom) },
      },
      vertexShader: `varying vec3 vWorldPos; void main() { vec4 wp = modelMatrix * vec4(position,1.0); vWorldPos = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `uniform vec3 topColor; uniform vec3 bottomColor; varying vec3 vWorldPos; void main() { float h = clamp((normalize(vWorldPos).y + 0.25) * 1.15, 0.0, 1.0); gl_FragColor = vec4(mix(bottomColor, topColor, h), 1.0); }`,
    });
    this.envGroup.add(new THREE.Mesh(new THREE.SphereGeometry(140, 24, 16), skyMat));

    // Reset default camera
    this.resetCamera(true);

    // Floating chassis slab(s) beneath the grid — leave TRUE recessed openings for Public River (Map 2) & Central Air-Gap (Map 3)!
    const boardW = map.width * TILE_SIZE + 1.2;
    const boardD = map.height * TILE_SIZE + 1.2;
    const deckMat = new THREE.MeshStandardMaterial({ color: pal.deck, metalness: 0.65, roughness: 0.48 });
    const addDeckSlab = (cx, cz, w, d) => {
      const slab = new THREE.Mesh(new RoundedBoxGeometry(w, 1.0, d, 2, 0.18), deckMat);
      slab.position.set(cx, -0.78, cz);
      slab.receiveShadow = true;
      this.mapGroup.add(slab);
    };
    if (map.theme === 'backbone') {
      // North slab (y=0..4) & South slab (y=6..10), leaving y=5 river canyon wide open!
      const northD = 5 * TILE_SIZE + 0.5;
      const southD = 5 * TILE_SIZE + 0.5;
      addDeckSlab(0, -boardD * 0.5 + northD * 0.5, boardW, northD);
      addDeckSlab(0, boardD * 0.5 - southD * 0.5, boardW, southD);
    } else if (map.theme === 'airgap') {
      // 4 border slabs around the central 5x5 Air-Gap chasm (x=6..10, y=3..7)!
      const topH = 3 * TILE_SIZE + 0.6;
      const botH = 3 * TILE_SIZE + 0.6;
      const sideW = 6 * TILE_SIZE + 0.6;
      addDeckSlab(0, -boardD * 0.5 + topH * 0.5, boardW, topH);
      addDeckSlab(0, boardD * 0.5 - botH * 0.5, boardW, botH);
      addDeckSlab(-boardW * 0.5 + sideW * 0.5, 0, sideW, 5 * TILE_SIZE);
      addDeckSlab(boardW * 0.5 - sideW * 0.5, 0, sideW, 5 * TILE_SIZE);
    } else {
      addDeckSlab(0, 0, boardW, boardD);
    }

    // Glowing trim frame around floating board (outer border rails only so river/chasm stay crisp)
    const railMat = new THREE.MeshStandardMaterial({ color: pal.deckEdge, emissive: pal.accent, emissiveIntensity: 0.25, metalness: 0.72, roughness: 0.32 });
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(boardW + 0.2, 0.14, 0.16), railMat);
    topRail.position.set(0, -0.22, -boardD * 0.5);
    const botRail = topRail.clone();
    botRail.position.z = boardD * 0.5;
    const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, boardD + 0.2), railMat);
    leftRail.position.set(-boardW * 0.5, -0.22, 0);
    const rightRail = leftRail.clone();
    rightRail.position.x = boardW * 0.5;
    this.mapGroup.add(topRail, botRail, leftRail, rightRail);

    // Deep under-chassis support trusses & cooling pylons
    for (let i = -1; i <= 1; i += 2) {
      for (let j = -1; j <= 1; j += 2) {
        const pylon = new THREE.Mesh(
          new THREE.CylinderGeometry(0.45, 0.9, 5.2, 6),
          new THREE.MeshStandardMaterial({ color: 0x162233, metalness: 0.7, roughness: 0.4 })
        );
        pylon.position.set(i * (boardW * 0.38), -3.5, j * (boardD * 0.34));
        this.mapGroup.add(pylon);
      }
    }

    // Build Tiles
    const linkGeo = new RoundedBoxGeometry(TILE_SIZE - 0.08, 0.22, TILE_SIZE - 0.08, 2, 0.06);
    const platGeo = new RoundedBoxGeometry(TILE_SIZE - 0.1, PLATFORM_HEIGHT + 0.22, TILE_SIZE - 0.1, 2, 0.08);
    const linkMat = new THREE.MeshStandardMaterial({
      map: this.textures.linkMap,
      bumpMap: this.textures.linkBump,
      bumpScale: 0.05,
      emissive: 0xffffff,
      emissiveMap: this.textures.linkEmissive,
      emissiveIntensity: 0.35,
      metalness: 0.45,
      roughness: 0.52,
    });
    const legacyMat = new THREE.MeshStandardMaterial({
      map: this.textures.legacyMap,
      bumpMap: this.textures.legacyBump,
      bumpScale: 0.06,
      emissive: 0xffffff,
      emissiveMap: this.textures.legacyEmissive,
      emissiveIntensity: 0.55,
      metalness: 0.5,
      roughness: 0.58,
    });
    const platMat = new THREE.MeshStandardMaterial({
      map: map.theme === 'airgap' ? this.textures.platformWarmMap : this.textures.platformMap,
      bumpMap: this.textures.platformBump,
      bumpScale: 0.04,
      emissive: map.theme === 'airgap' ? 0xd97706 : 0xffffff,
      emissiveMap: map.theme === 'airgap' ? null : this.textures.platformEmissive,
      emissiveIntensity: map.theme === 'airgap' ? 0.06 : 0.22,
      metalness: 0.52,
      roughness: 0.38,
    });
    const obsMat = new THREE.MeshStandardMaterial({
      map: map.theme === 'airgap' ? this.textures.bunkerMap : this.textures.serverMap,
      emissive: 0xffffff,
      emissiveMap: map.theme === 'airgap' ? this.textures.bunkerEmissive : this.textures.serverEmissive,
      emissiveIntensity: 0.38,
      metalness: 0.6,
      roughness: 0.42,
    });
    const obsCapMat = new THREE.MeshStandardMaterial({
      color: map.theme === 'airgap' ? 0x3b3328 : 0x1e2c40,
      metalness: 0.72,
      roughness: 0.38,
    });
    const obsTrimMat = new THREE.MeshStandardMaterial({
      color: map.theme === 'airgap' ? 0xd97706 : 0x2ee6d6,
      emissive: map.theme === 'airgap' ? 0xb45309 : 0x0ea5e9,
      emissiveIntensity: 0.42,
      metalness: 0.5,
      roughness: 0.3,
    });

    for (let gy = 0; gy < map.height; gy++) {
      for (let gx = 0; gx < map.width; gx++) {
        const ch = map.grid[gy][gx];
        const wpos = tileToWorld(map, gx, gy);

        if (ch === 'L' || ch === 'A' || ch === 'B' || ch === 'C' || ch === 'E' || ch === 'x' || ch === 'y') {
          const tile = new THREE.Mesh(linkGeo, linkMat);
          tile.position.set(wpos.x, -0.05, wpos.z);
          tile.receiveShadow = true;
          this.mapGroup.add(tile);
          this.tileMeshes.push(tile);
        } else if (ch === 'O') {
          const tile = new THREE.Mesh(linkGeo, legacyMat);
          tile.position.set(wpos.x, -0.04, wpos.z);
          tile.receiveShadow = true;
          this.mapGroup.add(tile);
          this.tileMeshes.push(tile);
        } else if (ch === 'P') {
          const plat = new THREE.Mesh(platGeo, platMat);
          plat.position.set(wpos.x, (PLATFORM_HEIGHT - 0.22) * 0.5, wpos.z);
          plat.castShadow = true;
          plat.receiveShadow = true;
          this.mapGroup.add(plat);
        } else if (ch === 'N') {
          const tile = new THREE.Mesh(linkGeo, linkMat);
          tile.position.set(wpos.x, -0.05, wpos.z);
          tile.receiveShadow = true;
          this.mapGroup.add(tile);
          this.buildSwitchNodeVisual(map, gx, gy, wpos);
        } else if (ch === 'X') {
          const h = 1.15 + ((gx * 3 + gy * 7) % 3) * 0.42;
          const rack = new THREE.Mesh(new RoundedBoxGeometry(TILE_SIZE - 0.24, h, TILE_SIZE - 0.24, 2, 0.08), obsMat);
          rack.position.set(wpos.x, h * 0.5 - 0.02, wpos.z);
          rack.castShadow = true;
          rack.receiveShadow = true;
          this.mapGroup.add(rack);
          // Brushed dark metallic roof plate (no bloom blow-out!) + subtle thin LED perimeter strip
          const cap = new THREE.Mesh(new THREE.BoxGeometry(TILE_SIZE - 0.32, 0.1, TILE_SIZE - 0.32), obsCapMat);
          cap.position.set(wpos.x, h + 0.01, wpos.z);
          cap.receiveShadow = true;
          const rim = new THREE.Mesh(new THREE.BoxGeometry(TILE_SIZE - 0.44, 0.06, 0.1), obsTrimMat);
          rim.position.set(wpos.x, h + 0.07, wpos.z + (TILE_SIZE - 0.52) * 0.42);
          this.mapGroup.add(cap, rim);
        } else if (ch === 'W') {
          // Open trench — river surface ribbon sits visibly at y = -0.18!
        } else if (ch === 'G') {
          // Open abyssal chasm! No floor block so player looks deep into containment rings below!
        }
      }
    }

    // Build Entry Portals
    for (const en of map.entries) {
      const wp = tileToWorld(map, en.x, en.y);
      const col = new THREE.Color(en.color);
      const arch = new THREE.Group();
      arch.position.set(wp.x, 0, wp.z);
      const pMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.35 });
      const glowMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.15, metalness: 0.3, roughness: 0.22 });
      for (const s of [-0.66, 0.66]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.55, 0.28), pMat);
        pillar.position.set(s, 0.77, 0);
        arch.add(pillar);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.26, 0.32), glowMat);
      lintel.position.set(0, 1.58, 0);
      arch.add(lintel);
      // Translucent ingress data-curtain shimmering inside the gateway
      const curtain = new THREE.Mesh(
        new THREE.PlaneGeometry(1.12, 1.42),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false })
      );
      curtain.position.set(0, 0.74, 0);
      arch.add(curtain);
      const pad = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.8, 24), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }));
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = 0.09;
      arch.add(pad);
      const badge = makeBadgeSprite(`${en.id} ${en.name}`, 'rgba(9, 18, 34, 0.88)', en.color, '#f8fafc', 3.45, 0.8);
      badge.position.set(0, 2.55, 0);
      arch.add(badge);
      this.mapGroup.add(arch);
      this.entryBadges.set(en.id, { arch, badge, entry: en, lastText: '' });
    }

    // Build Exit Core Vaults
    for (const ex of map.exits) {
      const wp = tileToWorld(map, ex.x, ex.y);
      const col = new THREE.Color(ex.color);
      const vault = new THREE.Group();
      vault.position.set(wp.x, 0, wp.z);
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(1.08, 1.24, 0.42, 8),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.58, roughness: 0.34 })
      );
      plinth.position.y = 0.21;
      vault.add(plinth);
      const coreMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.25, metalness: 0.25, roughness: 0.14 });
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), coreMat);
      core.position.y = 1.48;
      vault.add(core);
      const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.06, 8, 28), coreMat);
      r1.position.y = 1.48;
      const r2 = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.045, 8, 28), new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));
      r2.position.y = 1.48;
      r2.rotation.x = Math.PI * 0.35;
      vault.add(r1, r2);
        const groundHalo = new THREE.Mesh(
        new THREE.CircleGeometry(1.55, 28),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, depthWrite: false })
      );
      groundHalo.rotation.x = -Math.PI / 2;
      groundHalo.position.y = 0.08;
      const floorRing = new THREE.Mesh(
        new THREE.RingGeometry(1.26, 1.38, 6),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
      );
      floorRing.rotation.x = -Math.PI / 2;
      floorRing.position.y = 0.1;
      vault.add(groundHalo, floorRing);
      const exitLabel = ex.name.endsWith(ex.id) ? ex.name : `${ex.id} ${ex.name}`;
      const badge = makeBadgeSprite(exitLabel, 'rgba(15, 29, 54, 0.92)', ex.color, '#e0f2fe', 3.4, 0.85);
      badge.position.set(0, 3.0, 0);
      vault.add(badge);
      this.mapGroup.add(vault);
      this.exitCores.push({ core, r1, r2, floorRing, mat: coreMat, baseColor: col, badge });
    }

    // Subtle grounded district labels (depth-tested so towers/bosses cleanly stand in front!)
    for (const dist of map.districts || []) {
      const wp = tileToWorld(map, dist.x, dist.y);
      const lbl = makeBadgeSprite(dist.label, 'rgba(10, 18, 32, 0.72)', dist.color, '#e2e8f0', 2.25, 0.52, true);
      lbl.material.opacity = 0.85;
      lbl.position.set(wp.x, map.theme === 'airgap' && dist.label === '中央气隙' ? -0.1 : 0.42, wp.z);
      this.mapGroup.add(lbl);
    }

    // Build Theme-specific hero environment props & distant cyber horizon!
    this.buildThemeEnvironment(map, boardW, boardD);
  }

  buildSwitchNodeVisual(map, gx, gy, wpos) {
    const g = new THREE.Group();
    g.position.set(wpos.x, 0.05, wpos.z);

    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 0.98, 0.16, 8),
      new THREE.MeshStandardMaterial({ color: 0x3f4f63, metalness: 0.76, roughness: 0.32 })
    );
    g.add(collar);

    const statusMat = new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
    const statusRing = new THREE.Mesh(new THREE.RingGeometry(0.66, 0.84, 8), statusMat);
    statusRing.rotation.x = -Math.PI / 2;
    statusRing.position.y = 0.1;
    g.add(statusRing);

    const spinner = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.05, 6, 8),
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.8 })
    );
    spinner.rotation.x = Math.PI / 2;
    spinner.position.y = 0.11;
    g.add(spinner);

    // Cooldown radial arc (updated dynamically)
    const cdMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.86, 1.0, 24),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    cdMesh.rotation.x = -Math.PI / 2;
    cdMesh.position.y = 0.12;
    cdMesh.visible = false;
    g.add(cdMesh);

    // Hydraulic clamp collar ring that rises physically when node is isolated!
    const clampRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 0.26, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
    );
    clampRing.position.y = 0.02;
    clampRing.visible = false;
    g.add(clampRing);

    const meta = map.nodes.find((n) => n.x === gx && n.y === gy);
    const badge = makeBadgeSprite(meta?.id || 'N', 'rgba(8, 22, 32, 0.82)', '#10b981', '#a7f3d0', 1.12, 0.48, true);
    badge.position.set(0, 1.38, 0);
    g.add(badge);

    this.mapGroup.add(g);
    this.nodeVisuals.set(keyOf(gx, gy), { group: g, statusRing, statusMat, spinner, cdMesh, clampRing, badge, clampY: 0.02 });
  }

  buildThemeEnvironment(map, boardW, boardD) {
    const pal = map.palette;

    // 1. Deep layered Protocol Planes underneath the board
    const pMat1 = new THREE.MeshBasicMaterial({ map: this.textures.protocolGrid, transparent: true, opacity: 0.42, color: pal.protocolB });
    const pPlane1 = new THREE.Mesh(new THREE.PlaneGeometry(150, 150), pMat1);
    pPlane1.rotation.x = -Math.PI / 2;
    pPlane1.position.y = -4.2;
    this.envGroup.add(pPlane1);

    const pMat2 = new THREE.MeshBasicMaterial({ map: this.textures.protocolGrid, transparent: true, opacity: 0.25, color: pal.protocolA });
    const pPlane2 = new THREE.Mesh(new THREE.PlaneGeometry(190, 190), pMat2);
    pPlane2.rotation.x = -Math.PI / 2;
    pPlane2.position.y = -9.0;
    this.envGroup.add(pPlane2);

    // 2. Flowing distant data-stream ribbons deep below the floating island
    for (let i = 0; i < 18; i++) {
      const z = -34 + i * 4.2;
      const y = -4.2 - (i % 4) * 1.45;
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(5.2 + (i % 4) * 2.2, 0.07, 0.2),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? pal.accent : pal.protocolA, transparent: true, opacity: 0.36 })
      );
      seg.position.set(-55 + (i * 13) % 110, y, z);
      this.envGroup.add(seg);
      this.ambientStreams.push({ mesh: seg, speed: (i % 2 === 0 ? 1 : -1) * (5 + (i % 5) * 2.6), limit: 60 });
    }

    // 3. Distant floating network clusters around horizon
    const clusterMat = new THREE.MeshStandardMaterial({ color: pal.deck, metalness: 0.6, roughness: 0.45 });
    const glowMat = new THREE.MeshBasicMaterial({ color: pal.accent, transparent: true, opacity: 0.55 });
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + 0.15;
      const r = 38 + (i % 3) * 14;
      const h = 8 + (i % 5) * 4.5;
      const w = 3.2 + (i % 4) * 1.8;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), clusterMat);
      tower.position.set(Math.cos(a) * r, -8 + h * 0.5, Math.sin(a) * r);
      this.envGroup.add(tower);
      const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.28, w + 0.14), glowMat);
      band.position.set(tower.position.x, tower.position.y + h * 0.3, tower.position.z);
      this.envGroup.add(band);
    }

    // 4. Map-specific signature landmarks
    if (map.theme === 'intranet') {
      // Holographic DMZ Glass Divider Arch spanning across y=2
      const zDmz = tileToWorld(map, 8, 2).z;
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(26, 0.35, 0.12),
        new THREE.MeshBasicMaterial({ color: 0x2ee6d6, transparent: true, opacity: 0.32 })
      );
      wall.position.set(0, 1.35, zDmz);
      this.mapGroup.add(wall);
      // Flanking glass cooling towers outside the floating island
      const towerMat = new THREE.MeshStandardMaterial({ color: 0x1e334d, metalness: 0.72, roughness: 0.28 });
      const glassMat = new THREE.MeshStandardMaterial({ color: 0x2ee6d6, emissive: 0x0ea5e9, emissiveIntensity: 0.28, transparent: true, opacity: 0.45 });
      for (const [tx, tz] of [[-19.5, -9], [19.5, -9], [-19.5, 9], [19.5, 9]]) {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 7.5, 8), towerMat);
        base.position.set(tx, -2.5, tz);
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 6.2, 8), glassMat);
        core.position.set(tx, -1.8, tz);
        this.mapGroup.add(base, core);
      }
      // Subtle amber inspection beacons along West 旧系统网段 edge
      for (const gy of [5, 7, 9]) {
        const wp = tileToWorld(map, 0, gy);
        const b = new THREE.Mesh(
          new THREE.CylinderGeometry(0.1, 0.14, 0.55, 6),
          new THREE.MeshBasicMaterial({ color: 0xf59e0b })
        );
        b.position.set(wp.x - 0.88, 1.45, wp.z);
        this.mapGroup.add(b);
      }
    } else if (map.theme === 'backbone') {
      // Public Internet River animated glowing surface clearly visible in open canyon across y=5!
      const zRiver = tileToWorld(map, 0, 5).z;
      const river = new THREE.Mesh(
        new THREE.PlaneGeometry(boardW + 46, TILE_SIZE * 1.18),
        new THREE.MeshBasicMaterial({ map: this.textures.riverMap, transparent: true, opacity: 0.96 })
      );
      river.rotation.x = -Math.PI / 2;
      river.position.set(0, -0.22, zRiver);
      this.mapGroup.add(river);
      this.riverMesh = river;

      // Fast luminous data packet orbs surging along the 公网流 river canyon!
      for (let i = 0; i < 16; i++) {
        const orb = new THREE.Mesh(
          new THREE.BoxGeometry(0.85 + (i % 3) * 0.45, 0.08, 0.16),
          new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0x38bdf8 : (i % 3 === 1 ? 0x2ee6d6 : 0xa78bfa), transparent: true, opacity: 0.9 })
        );
        orb.position.set(-34 + (i * 4.6), -0.14, zRiver + ((i % 5) - 2) * 0.34);
        this.mapGroup.add(orb);
        this.riverPackets.push({ mesh: orb, speed: 6.5 + (i % 4) * 2.2 });
      }

      // Cable-stayed bridge trusses + steel support piers over the 3 river crossings (x=1, x=8, x=14)
      for (const cx of [1, 8, 14]) {
        const bx = tileToWorld(map, cx, 5).x;
        const trussCol = cx === 8 ? 0xf59e0b : 0x38bdf8;
        for (const s of [-0.9, 0.9]) {
          const arc = new THREE.Mesh(
            new THREE.TorusGeometry(1.45, 0.08, 6, 20, Math.PI),
            new THREE.MeshStandardMaterial({ color: 0x475569, emissive: trussCol, emissiveIntensity: 0.45, metalness: 0.8, roughness: 0.3 })
          );
          arc.position.set(bx + s, 0.12, zRiver);
          arc.rotation.y = Math.PI / 2;
          this.mapGroup.add(arc);
          const pier = new THREE.Mesh(
            new THREE.CylinderGeometry(0.16, 0.24, 3.6, 6),
            new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.4 })
          );
          pier.position.set(bx + s, -1.9, zRiver);
          this.mapGroup.add(pier);
        }
      }
      // Geodesic data center domes & cooling spires behind Data Centers X & Y
      for (const ex of map.exits) {
        const wp = tileToWorld(map, ex.x, ex.y);
        const spire = new THREE.Mesh(
          new THREE.CylinderGeometry(1.2, 2.2, 12, 12),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.35 })
        );
        spire.position.set(wp.x + (ex.id === 'Y' ? 4.2 : 0), -2.5, wp.z + (ex.id === 'X' ? -4.2 : 0));
        const dome = new THREE.Mesh(
          new THREE.IcosahedronGeometry(1.65, 1),
          new THREE.MeshStandardMaterial({ color: ex.color, wireframe: true, emissive: ex.color, emissiveIntensity: 0.5 })
        );
        dome.position.set(spire.position.x, 3.8, spire.position.z);
        this.mapGroup.add(spire, dome);
      }
    } else if (map.theme === 'airgap') {
      // Dramatic central Air-Gap chasm containment frames (clean EdgesGeometry — zero diagonal clutter!)
      const center = tileToWorld(map, 8, 5);
      const frameGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(9.8, 0.16, 9.8));
      for (let i = 0; i < 6; i++) {
        const ring = new THREE.LineSegments(
          frameGeo,
          new THREE.LineBasicMaterial({ color: i % 2 === 0 ? 0xf43f5e : 0xf59e0b, transparent: true, opacity: 0.72 - i * 0.08 })
        );
        ring.position.set(center.x, -0.5 - i * 1.25, center.z);
        this.mapGroup.add(ring);
        this.chasmRings.push(ring);
      }
      // Vertical high-voltage copper busbar columns inside the chasm corners
      const busMat = new THREE.MeshStandardMaterial({ color: 0xb45309, emissive: 0xf59e0b, emissiveIntensity: 0.35, metalness: 0.85, roughness: 0.25 });
      for (const [bx, bz] of [[-4.7, -4.7], [4.7, -4.7], [-4.7, 4.7], [4.7, 4.7]]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 12, 8), busMat);
        col.position.set(center.x + bx, -5.6, center.z + bz);
        this.mapGroup.add(col);
      }
      // Industrial hazard curbing rim hugging the chasm
      const curbMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.55, roughness: 0.45 });
      for (const s of [-5.08, 5.08]) {
        const c1 = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.18, 0.24), curbMat);
        c1.position.set(center.x, 0.02, center.z + s);
        const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 10.4), curbMat);
        c2.position.set(center.x + s, 0.02, center.z);
        this.mapGroup.add(c1, c2);
      }
      // Industrial overhead yellow-steel gantry crane arches flanking the chasm + gliding trolley!
      const gantryMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.65, roughness: 0.4 });
      for (const gxOff of [-5.4, 5.4]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 11.2), gantryMat);
        beam.position.set(center.x + gxOff, 3.2, center.z);
        this.mapGroup.add(beam);
        for (const gzOff of [-5.3, 5.3]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.34, 3.4, 0.34), gantryMat);
          leg.position.set(center.x + gxOff, 1.5, center.z + gzOff);
          this.mapGroup.add(leg);
        }
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(11.1, 0.26, 0.38), gantryMat);
      bridge.position.set(center.x, 3.45, center.z);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.55), new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
      lamp.position.set(0, -0.22, 0);
      bridge.add(lamp);
      this.mapGroup.add(bridge);
      this.craneTrolley = bridge;
    }
  }

  clearEntityCaches() {
    this.clearGroup(this.entityGroup);
    this.clearGroup(this.fxGroup);
    this.towerMeshes.clear();
    this.isolatorMeshes.clear();
    this.enemyMeshes.clear();
    this.projMeshes.clear();
    this.tempLinkMeshes.clear();
    this.telegraphMeshes.clear();
    this.activeBeams = [];
    this.particles = [];
    this.rings = [];
    this.clearSealedMarkers();
    this.dyingEffects = [];
    this.normalPackets = [];
  }

  disposeSprite(obj) {
    if (!obj) return;
    if (obj.material?.map) obj.material.map.dispose();
    if (obj.material) obj.material.dispose();
  }

  disposeObjectTree(root) {
    if (!root) return;
    root.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (obj.material.map) obj.material.map.dispose();
        obj.material.dispose();
      }
    });
  }

  clearSealedMarkers() {
    for (const m of this.sealedMarkers) {
      this.previewGroup.remove(m);
      if (m.geometry) m.geometry.dispose();
      if (m.material?.map) m.material.map.dispose();
      if (m.material) m.material.dispose();
    }
    this.sealedMarkers = [];
    this.lastSealedKey = '';
  }

  // ---------- CAMERA CONTROLS ----------
  resetCamera(immediate = false) {
    const dc = this.mapRef?.defaultCamera || { yaw: 0, pitch: 0.88, distance: 35, targetX: 0, targetZ: 0.3 };
    this.camGoal = { ...dc };
    if (immediate) {
      this.cam = { ...dc };
      this.applyCamera();
    }
  }

  orbit(dx, dy) {
    this.camGoal.yaw -= dx * 0.0065;
    this.camGoal.pitch = Math.max(0.38, Math.min(1.42, this.camGoal.pitch + dy * 0.0055));
  }

  pan(dx, dy) {
    const scale = this.camGoal.distance * 0.0012;
    const rightX = Math.cos(this.camGoal.yaw);
    const rightZ = -Math.sin(this.camGoal.yaw);
    const fwdX = -Math.sin(this.camGoal.yaw);
    const fwdZ = -Math.cos(this.camGoal.yaw);
    this.camGoal.targetX = Math.max(-18, Math.min(18, this.camGoal.targetX - (dx * rightX - dy * fwdX) * scale));
    this.camGoal.targetZ = Math.max(-12, Math.min(12, this.camGoal.targetZ - (dx * rightZ - dy * fwdZ) * scale));
  }

  zoom(deltaY) {
    const factor = deltaY > 0 ? 1.09 : 0.91;
    this.camGoal.distance = Math.max(12, Math.min(58, this.camGoal.distance * factor));
  }

  setCameraGoal(cfg, immediate = false) {
    this.camGoal = {
      yaw: cfg.yaw ?? this.camGoal.yaw,
      pitch: cfg.pitch ?? this.camGoal.pitch,
      distance: cfg.distance ?? this.camGoal.distance,
      targetX: cfg.targetX ?? this.camGoal.targetX,
      targetZ: cfg.targetZ ?? this.camGoal.targetZ,
    };
    if (immediate) {
      this.cam = { ...this.camGoal };
      this.applyCamera();
    }
  }

  applyCamera() {
    const cosP = Math.cos(this.cam.pitch);
    const sx = Math.sin(this.cam.yaw) * cosP * this.cam.distance;
    const sy = Math.sin(this.cam.pitch) * this.cam.distance;
    const sz = Math.cos(this.cam.yaw) * cosP * this.cam.distance;
    const jx = this.shake > 0 ? (Math.sin(this.visualTime * 90) * this.shake * 0.4) : 0;
    const jz = this.shake > 0 ? (Math.cos(this.visualTime * 77) * this.shake * 0.4) : 0;
    this.camera.position.set(this.cam.targetX + sx + jx, sy, this.cam.targetZ + sz + jz);
    this.camera.lookAt(this.cam.targetX, 0.25, this.cam.targetZ);
    this.camera.updateMatrixWorld();
  }

  // Screen -> World ground picking
  pickTileFromClient(clientX, clientY, preferPlatform = false) {
    if (!this.mapRef) return null;
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hit = new THREE.Vector3();
    const plane = preferPlatform ? this.platformPlane : this.groundPlane;
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null;
    const gx = Math.round(hit.x / TILE_SIZE + (this.mapRef.width - 1) / 2);
    const gy = Math.round(hit.z / TILE_SIZE + (this.mapRef.height - 1) / 2);
    if (gx < 0 || gy < 0 || gx >= this.mapRef.width || gy >= this.mapRef.height) return null;
    return { gx, gy, wx: hit.x, wz: hit.z };
  }

  worldToScreen(wx, wy, wz) {
    const v = new THREE.Vector3(wx, wy, wz);
    v.project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
      visible: v.z >= -1 && v.z <= 1,
    };
  }

  // ---------- ROUTE RIBBONS ----------
  rebuildRoutes(engine, previewData = null) {
    while (this.routeGroup.children.length > 0) {
      const ch = this.routeGroup.children.pop();
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material) ch.material.dispose();
    }
    const map = engine.map;
    const entries = map.entries;

    const addRibbon = (path, colorHex, yBase, offsetSide, width, opacity, isDashed = false) => {
      if (!path || path.length < 2) return;
      const pts = path.map((p) => {
        const w = tileToWorld(map, p.x, p.y);
        return new THREE.Vector3(w.x, yBase, w.z);
      });
      // Offset parallel routes slightly so overlapping lanes stay cleanly separated
      const shifted = pts.map((pt, i) => {
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const tx = next.x - prev.x;
        const tz = next.z - prev.z;
        const len = Math.hypot(tx, tz) || 1;
        return new THREE.Vector3(pt.x + (-tz / len) * offsetSide, pt.y, pt.z + (tx / len) * offsetSide);
      });

      if (isDashed) {
        for (let i = 0; i < shifted.length - 1; i++) {
          const a = shifted[i];
          const b = shifted[i + 1];
          const len = a.distanceTo(b);
          const seg = new THREE.Mesh(
            new THREE.BoxGeometry(width, 0.08, len * 0.66),
            new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity, depthWrite: false })
          );
          seg.position.lerpVectors(a, b, 0.5);
          seg.lookAt(b);
          seg.userData.isPreviewDash = true;
          this.routeGroup.add(seg);
        }
      } else {
        for (let i = 0; i < shifted.length - 1; i++) {
          const a = shifted[i];
          const b = shifted[i + 1];
          const len = a.distanceTo(b);
          const seg = new THREE.Mesh(
            new THREE.BoxGeometry(width, 0.055, len + width * 0.35),
            new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity, depthWrite: false })
          );
          seg.position.lerpVectors(a, b, 0.5);
          seg.lookAt(b);
          this.routeGroup.add(seg);

          // Tiny directional chevron arrow every 2 tiles
          if (i % 2 === 1) {
            const cone = new THREE.Mesh(
              new THREE.ConeGeometry(width * 1.15, 0.36, 3),
              new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: Math.min(1, opacity + 0.2), depthWrite: false })
            );
            cone.position.lerpVectors(a, b, 0.52);
            cone.position.y += 0.04;
            cone.lookAt(b.x, cone.position.y, b.z);
            cone.rotateX(Math.PI / 2);
            this.routeGroup.add(cone);
          }
        }
      }
    };

    entries.forEach((en, idx) => {
      const route = engine.entryRoutes[en.id];
      const offset = (idx - (entries.length - 1) * 0.5) * 0.28;
      const isChangedInPreview = previewData?.changedEntries?.includes(en.id);
      const opacity = previewData ? (isChangedInPreview ? 0.24 : 0.45) : (engine.routeChangeFlash[en.id] ? 0.96 : 0.72);
      const w = engine.routeChangeFlash[en.id] ? 0.22 : 0.14;
      addRibbon(route?.path, new THREE.Color(en.color), 0.11 + idx * 0.025, offset, w, opacity, false);

      if (isChangedInPreview && previewData.previewRoutes?.[en.id]) {
        addRibbon(previewData.previewRoutes[en.id].path, new THREE.Color(0xffffff), 0.22 + idx * 0.03, offset, 0.24, 0.95, true);
        addRibbon(previewData.previewRoutes[en.id].path, new THREE.Color(en.color), 0.19 + idx * 0.03, offset, 0.32, 0.72, true);
      }
    });
  }

  // ---------- EVENTS -> VFX ----------
  processEvents(events) {
    for (const ev of events) {
      if (ev.type === 'meleeArc') {
        this.spawnBeam(ev.tower.x, 0.8, ev.tower.z, ev.target.x, 0.65, ev.target.z, 0x38bdf8, 0.12, 0.14);
        this.spawnSparks(ev.target.x, 0.6, ev.target.z, 0x7dd3fc, 5);
      } else if (ev.type === 'enemyMeleeBite') {
        this.spawnBeam(ev.enemy.x, 0.52, ev.enemy.z, ev.tower.x, 0.72, ev.tower.z, 0xef4444, 0.1, 0.18);
        this.spawnSparks(ev.tower.x, 0.75, ev.tower.z, 0xf87171, 6);
      } else if (ev.type === 'pierceShot') {
        this.spawnBeam(ev.x1, ev.y1, ev.z1, ev.x2, ev.y2, ev.z2, 0x38bdf8, 0.18, 0.32);
        this.spawnSparks(ev.x2, ev.y2, ev.z2, 0x7dd3fc, 8);
      } else if (ev.type === 'sandboxPulse') {
        this.spawnRing(ev.tower.x, 0.22, ev.tower.z, ev.radius, 0xa78bfa, 0.48);
        this.spawnSparks(ev.tower.x, 1.15, ev.tower.z, 0xc4b5fd, 7);
      } else if (ev.type === 'skillCast') {
        if (ev.skill === 'snare') {
          this.spawnRing(ev.tower.x, 0.25, ev.tower.z, ev.radius, 0xfbbf24, 0.7);
          this.spawnSparks(ev.tower.x, 1.1, ev.tower.z, 0xfde68a, 14);
        } else if (ev.skill === 'failover') {
          this.spawnRing(ev.tower.x, 0.35, ev.tower.z, ev.radius, 0x34d399, 0.75);
          for (const a of ev.affected || []) {
            this.spawnRing(a.x, 0.4, a.z, 1.7, 0x6ee7b7, 0.65);
            this.spawnBeam(ev.tower.x, 1.4, ev.tower.z, a.x, 1.1, a.z, 0x34d399, 0.12, 0.55);
          }
        }
      } else if (ev.type === 'enemyRevealed') {
        this.spawnRing(ev.enemy.x, 0.4, ev.enemy.z, 1.35, 0xd946ef, 0.45);
        this.spawnSparks(ev.enemy.x, 0.7, ev.enemy.z, 0xf0abfc, 8);
      } else if (ev.type === 'trojanPayload') {
        this.spawnRing(ev.x, 0.35, ev.z, ev.radius, 0xd946ef, 0.6);
        this.spawnSparks(ev.x, 0.7, ev.z, 0xf43f5e, 18);
        this.shake = Math.max(this.shake, 0.35);
      } else if (ev.type === 'enemyKilled') {
        this.spawnSparks(ev.x, ev.enemy.flying ? FLY_HEIGHT : 0.65, ev.z, ev.enemy.isBoss ? 0xf59e0b : 0xf97316, ev.enemy.isBoss ? 40 : 12);
        if (ev.enemy.isBoss) {
          this.spawnRing(ev.x, 0.5, ev.z, 5.5, 0xf43f5e, 0.9);
          this.shake = 0.8;
        }
      } else if (ev.type === 'towerDestroyed' || ev.type === 'isolatorDestroyed') {
        this.spawnSparks(ev.x, 0.8, ev.z, 0xf97316, 28);
        this.spawnRing(ev.x, 0.3, ev.z, 2.8, 0xf43f5e, 0.65);
        this.shake = Math.max(this.shake, 0.5);
      } else if (ev.type === 'nodeIsolated') {
        this.spawnRing(ev.x, 0.25, ev.z, 2.4, 0x10b981, 0.55);
        this.spawnSparks(ev.x, 0.9, ev.z, 0x6ee7b7, 14);
      } else if (ev.type === 'nodeReopened') {
        this.spawnRing(ev.x, 0.25, ev.z, 2.5, 0xf59e0b, 0.6);
        this.spawnSparks(ev.x, 0.85, ev.z, 0xfde68a, 12);
      } else if (ev.type === 'bossSpawn') {
        this.spawnRing(ev.x, 0.35, ev.z, 4.6, 0xf43f5e, 0.95);
        this.spawnSparks(ev.x, 1.1, ev.z, 0xfb7185, 28);
        this.shake = Math.max(this.shake, 0.52);
      } else if (ev.type === 'projectileImpact') {
        const col = ev.kind === 'encrypt' ? 0xf43f5e : (ev.kind === 'suppress' ? 0x67e8f9 : 0x60a5fa);
        this.spawnSparks(ev.x, ev.y, ev.z, col, ev.kind === 'encrypt' ? 7 : 4);
        if (ev.kind === 'suppress') this.spawnRing(ev.x, Math.max(0.22, ev.y - 0.35), ev.z, 0.9, 0x67e8f9, 0.25);
        else if (ev.kind === 'encrypt') this.spawnRing(ev.x, Math.max(0.3, ev.y - 0.4), ev.z, 1.35, 0xf43f5e, 0.38);
      } else if (ev.type === 'bossPhase') {
        const b = ev.boss;
        if (b) {
          const col = b.type === 'mirage' ? 0xa855f7 : (b.type === 'wankui' ? 0xf97316 : 0xf43f5e);
          this.spawnRing(b.x, 0.35, b.z, b.type === 'mirage' ? 5.5 * TILE_SIZE : 4.2, col, 0.9);
          this.spawnRing(b.x, 0.8, b.z, 2.8, 0xffffff, 0.55);
          this.spawnSparks(b.x, 1.2, b.z, col, 24);
          this.shake = Math.max(this.shake, 0.62);
        }
      } else if (ev.type === 'flooderRam') {
        this.spawnBeam(ev.x, 0.6, ev.z, ev.tx, 0.7, ev.tz, 0xf97316, 0.16, 0.22);
        this.spawnSparks(ev.tx, 0.7, ev.tz, 0xfb923c, 10);
      } else if (ev.type === 'packerShield') {
        for (const t of ev.targets) {
          this.spawnBeam(ev.packer.x, 0.9, ev.packer.z, t.x, 0.6, t.z, 0x8b5cf6, 0.08, 0.4);
        }
      } else if (ev.type === 'ransomwareFire') {
        this.spawnBeam(ev.enemy.x, 1.0, ev.enemy.z, ev.tower.x, 1.1, ev.tower.z, 0xf43f5e, 0.07, 0.28);
      } else if (ev.type === 'bossShockImpact') {
        this.spawnRing(ev.x, 0.3, ev.z, ev.radius, 0xf97316, 0.75);
        this.spawnSparks(ev.x, 0.9, ev.z, 0xfef08a, 24);
        this.shake = 0.65;
      } else if (ev.type === 'itemUsed') {
        if (ev.itemId === 'downgrade') {
          this.spawnRing(ev.x, 0.22, ev.z, ev.radius * TILE_SIZE, 0xfbbf24, 0.75);
        } else if (ev.itemId === 'restore' && ev.tower) {
          this.spawnRing(ev.tower.x, 0.3, ev.tower.z, 1.8, 0x34d399, 0.6);
          this.spawnSparks(ev.tower.x, 1.0, ev.tower.z, 0x6ee7b7, 14);
        } else if (ev.itemId === 'isolator') {
          this.spawnRing(ev.x, 0.28, ev.z, 2.2, 0xf59e0b, 0.55);
        }
      } else if (ev.type === 'coreHit') {
        this.shake = Math.max(this.shake, 0.55);
        this.spawnRing(ev.x, 0.45, ev.z, 3.2, 0xf43f5e, 0.75);
      } else if (ev.type === 'wormClone') {
        this.spawnRing(ev.x, 0.22, ev.z, 1.1, 0xef4444, 0.35);
      } else if (ev.type === 'bossRouteAlter') {
        this.spawnRing(ev.x, 0.3, ev.z, 3.0, ev.kind === 'blackhole' ? 0xa855f7 : 0xf43f5e, 0.75);
        this.shake = Math.max(this.shake, 0.48);
      }
    }
  }

  spawnBeam(x1, y1, z1, x2, y2, z2, colorHex, thickness = 0.1, life = 0.2) {
    const a = new THREE.Vector3(x1, y1, z1);
    const b = new THREE.Vector3(x2, y2, z2);
    const len = a.distanceTo(b);
    if (len < 0.05) return;
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(thickness * 0.5, thickness * 0.5, len, 6),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95, depthWrite: false })
    );
    mesh.position.lerpVectors(a, b, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
    this.fxGroup.add(mesh);
    this.activeBeams.push({ mesh, life, maxLife: life });
  }

  spawnRing(x, y, z, maxRadius, colorHex, life = 0.5) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 1.0, 32),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    this.fxGroup.add(mesh);
    this.rings.push({ mesh, life, maxLife: life, maxRadius });
  }

  spawnSparks(x, y, z, colorHex, count = 8) {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.14, 0.14),
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 })
      );
      m.position.set(x, y, z);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * 5.0;
      this.fxGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 2.0 + Math.random() * 4.5,
        vz: Math.sin(ang) * spd,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
      });
    }
  }

  updatePreviewOverlays(engine, uiState) {
    const hover = uiState?.hoverTile;
    const selTower = uiState?.selectedTower;
    const drag = uiState?.dragState;
    const prev = drag && hover ? drag.preview : null;

    // Selection ring & range
    let showRange = false;
    let rWorld = 0;
    let rX = 0;
    let rZ = 0;
    let rColor = 0x38bdf8;
    let sectorYaw = null;
    let sectorArc = 0;

    // Build cache key for downgrade tile highlights & anti-sealing badges (avoids per-frame CanvasTexture leaks)
    let sealedKey = '';
    let sealedEntries = [];
    let sealedEnemies = [];
    if (drag && hover && prev) {
      if (drag.isItem && drag.kind === 'downgrade' && prev.ok && prev.tiles?.length) {
        sealedKey = `dg:${prev.tiles.join('|')}`;
      } else if (!prev.ok) {
        sealedEntries = prev.blockedEntries || [];
        sealedEnemies = prev.blockedEnemies || [];
        if (sealedEntries.length || sealedEnemies.length) {
          const eKey = sealedEntries.map((m) => `E${m.id}@${m.x},${m.y}`).join('|');
          const mKey = sealedEnemies.map((m) => `M${m.id}:${m.name}@${m.x},${m.y}`).join('|');
          sealedKey = `deny:${eKey};${mKey}`;
        }
      }
    }
    if (sealedKey !== this.lastSealedKey) {
      this.clearSealedMarkers();
      this.lastSealedKey = sealedKey;
      if (sealedKey.startsWith('dg:')) {
        for (const tk of prev.tiles) {
          const [tx, ty] = tk.split(',').map(Number);
          const wp = tileToWorld(engine.map, tx, ty);
          const hl = new THREE.Mesh(
            new THREE.PlaneGeometry(TILE_SIZE * 0.88, TILE_SIZE * 0.88),
            new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.34, depthWrite: false })
          );
          hl.rotation.x = -Math.PI / 2;
          hl.position.set(wp.x, 0.16, wp.z);
          this.previewGroup.add(hl);
          this.sealedMarkers.push(hl);
        }
      } else if (sealedKey.startsWith('deny:')) {
        const seenTiles = new Map();
        for (const mk of sealedEntries) {
          seenTiles.set(`${mk.x},${mk.y}`, { x: mk.x, y: mk.y, label: `入口${mk.id}`, isEntry: true });
        }
        for (const mk of sealedEnemies) {
          const tk = `${mk.x},${mk.y}`;
          if (!seenTiles.has(tk)) {
            seenTiles.set(tk, { x: mk.x, y: mk.y, label: mk.name, isEntry: false });
          }
        }
        for (const mk of seenTiles.values()) {
          const mp = tileToWorld(engine.map, mk.x, mk.y);
          const xRing = new THREE.Mesh(
            new THREE.RingGeometry(0.6, 0.96, 4),
            new THREE.MeshBasicMaterial({ color: 0xf43f5e, side: THREE.DoubleSide, transparent: true, opacity: 0.96 })
          );
          xRing.rotation.x = -Math.PI / 2;
          xRing.position.set(mp.x, 0.35, mp.z);
          const xBadge = makeBadgeSprite(`✕ 封死:${mk.label}`, 'rgba(120, 12, 32, 0.94)', '#fb7185', '#ffe4e6', 2.8, 0.62, false);
          xBadge.position.set(mp.x, mk.isEntry ? 3.35 : 1.95, mp.z);
          this.previewGroup.add(xRing, xBadge);
          this.sealedMarkers.push(xRing, xBadge);
        }
      }
    }

    if (drag && hover) {
      const wpos = tileToWorld(engine.map, hover.gx, hover.gy);
      this.hoverMesh.visible = true;
      this.hoverMesh.position.set(wpos.x, engine.getTileChar(hover.gx, hover.gy) === 'P' ? PLATFORM_HEIGHT + 0.08 : 0.16, wpos.z);
      this.hoverMesh.material.color.setHex(prev?.ok ? 0x10b981 : 0xf43f5e);

      if (!drag.isItem) {
        const def = TOWER_DEFS[drag.kind];
        rWorld = (def.range || 1.2) * TILE_SIZE;
        rX = wpos.x;
        rZ = wpos.z;
        rColor = prev?.ok ? new THREE.Color(def.color).getHex() : 0xf43f5e;
        showRange = true;
        if (drag.kind === 'interceptor') {
          sectorYaw = drag.aimYaw ?? 0;
          sectorArc = def.arcDeg || 112;
        }
      } else if (drag.kind === 'downgrade') {
        rWorld = 1.9 * TILE_SIZE;
        rX = wpos.x;
        rZ = wpos.z;
        rColor = prev?.ok ? 0xfbbf24 : 0xf43f5e;
        showRange = true;
      }

      const pk = `${hover.gx},${hover.gy},${drag.kind},${prev?.ok},${engine.routeVersion}`;
      if (pk !== this.lastPreviewKey) {
        this.lastPreviewKey = pk;
        this.rebuildRoutes(engine, prev?.previewRoutes ? prev : null);
      }
    } else {
      this.hoverMesh.visible = false;
      if (this.lastPreviewKey !== '' || this.lastRouteVersion !== engine.routeVersion) {
        this.lastPreviewKey = '';
        this.lastRouteVersion = engine.routeVersion;
        this.rebuildRoutes(engine, null);
      }
    }

    if (selTower && !selTower.dead) {
      this.selectMesh.visible = true;
      this.selectMesh.position.set(selTower.x, selTower.onNode || !isWalkableTerrain(engine.getTileChar(selTower.gx, selTower.gy)) ? PLATFORM_HEIGHT + 0.08 : 0.16, selTower.z);
      if (!showRange) {
        showRange = true;
        rWorld = selTower.range * TILE_SIZE;
        rX = selTower.x;
        rZ = selTower.z;
        rColor = new THREE.Color(TOWER_DEFS[selTower.kind].color).getHex();
        if (selTower.kind === 'interceptor') {
          sectorYaw = selTower.facingYaw;
          sectorArc = selTower.arcDeg || 112;
        }
      }
    } else {
      this.selectMesh.visible = false;
    }

    if (showRange && sectorYaw === null) {
      this.rangeMesh.visible = true;
      this.rangeRing.visible = true;
      this.rangeMesh.position.set(rX, 0.24, rZ);
      this.rangeRing.position.set(rX, 0.26, rZ);
      this.rangeMesh.scale.set(rWorld, rWorld, 1);
      this.rangeRing.scale.set(rWorld, rWorld, 1);
      this.rangeMesh.material.color.setHex(rColor);
      this.rangeRing.material.color.setHex(rColor);
      if (this.sectorMesh) this.sectorMesh.visible = false;
    } else if (showRange && sectorYaw !== null) {
      this.rangeMesh.visible = false;
      this.rangeRing.visible = false;
      const sk = `${rWorld.toFixed(2)}_${sectorArc}`;
      if (!this.sectorMesh || sk !== this.lastSectorKey) {
        if (this.sectorMesh) {
          this.previewGroup.remove(this.sectorMesh);
          this.sectorMesh.geometry.dispose();
          this.sectorMesh.material.dispose();
        }
        this.lastSectorKey = sk;
        const rad = (sectorArc * Math.PI) / 180;
        // Local -Y wedge -> R_x(-PI/2) maps local -Y to world +Z; then YXZ R_y(sectorYaw) maps +Z to (+sin(yaw), 0, +cos(yaw)) matching engine atan2(dx, dz)!
        const geo = new THREE.CircleGeometry(rWorld, 36, -Math.PI * 0.5 - rad * 0.5, rad);
        this.sectorMesh = new THREE.Mesh(
          geo,
          new THREE.MeshBasicMaterial({ color: rColor, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false })
        );
        this.sectorMesh.rotation.order = 'YXZ';
        this.sectorMesh.rotation.x = -Math.PI / 2;
        this.previewGroup.add(this.sectorMesh);
      }
      this.sectorMesh.visible = true;
      this.sectorMesh.material.color.setHex(rColor);
      this.sectorMesh.rotation.y = sectorYaw;
      this.sectorMesh.position.set(rX, PLATFORM_HEIGHT + 0.09, rZ);
    } else {
      this.rangeMesh.visible = false;
      this.rangeRing.visible = false;
      if (this.sectorMesh) this.sectorMesh.visible = false;
    }
  }

  // ---------- MAIN SYNC & RENDER ----------
  renderFrame(engine, uiState, dtVisual, forceFlush = false, camDt = dtVisual, skipFxTick = false) {
    if (this.currentMapId !== engine.mapId) {
      this.loadMap(engine.map);
    }

    this.visualTime += dtVisual;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dtVisual * 1.9);
    if (!skipFxTick) this.tickEffects(dtVisual);

    // Smooth camera lerp (stays responsive while paused via camDt)
    const damp = Math.min(1, camDt * 9.5);
    this.cam.yaw += (this.camGoal.yaw - this.cam.yaw) * damp;
    this.cam.pitch += (this.camGoal.pitch - this.cam.pitch) * damp;
    this.cam.distance += (this.camGoal.distance - this.cam.distance) * damp;
    this.cam.targetX += (this.camGoal.targetX - this.cam.targetX) * damp;
    this.cam.targetZ += (this.camGoal.targetZ - this.cam.targetZ) * damp;
    this.applyCamera();

    // Animate environment
    if (this.riverMesh) {
      this.textures.riverMap.offset.x -= dtVisual * 0.42;
    }
    if (this.textures.protocolGrid) {
      this.textures.protocolGrid.offset.x -= dtVisual * 0.014;
    }
    for (const rp of this.riverPackets) {
      rp.mesh.position.x += rp.speed * dtVisual;
      if (rp.mesh.position.x > 36) rp.mesh.position.x = -36;
    }
    if (this.craneTrolley) {
      this.craneTrolley.position.z = Math.sin(this.visualTime * 0.28) * 3.8;
    }
    for (const st of this.ambientStreams) {
      st.mesh.position.x += st.speed * dtVisual;
      if (st.mesh.position.x > st.limit) st.mesh.position.x = -st.limit;
      if (st.mesh.position.x < -st.limit) st.mesh.position.x = st.limit;
    }
    for (let i = 0; i < this.chasmRings.length; i++) {
      this.chasmRings[i].rotation.y = this.visualTime * (i % 2 === 0 ? 0.14 : -0.14);
    }
    for (const ex of this.exitCores) {
      ex.core.rotation.y = this.visualTime * 0.9;
      ex.core.position.y = 1.48 + Math.sin(this.visualTime * 2.2) * 0.1;
      ex.r1.rotation.x = this.visualTime * 0.8;
      ex.r1.rotation.y = this.visualTime * 0.5;
      ex.r2.rotation.z = -this.visualTime * 0.7;
      if (ex.floorRing) ex.floorRing.rotation.z = this.visualTime * 0.45;
      const dmgRatio = engine.coreHp / engine.coreMaxHp;
      if (dmgRatio < 0.4) ex.mat.color.setHex(0xf43f5e).lerp(ex.baseColor, dmgRatio / 0.4);
      else ex.mat.color.copy(ex.baseColor);
      if (ex.badge) {
        if (!this._tmpVec) this._tmpVec = new THREE.Vector3();
        ex.badge.getWorldPosition(this._tmpVec);
        const f = Math.min(1.0, Math.max(0.28, this.camera.position.distanceTo(this._tmpVec) / 30));
        ex.badge.scale.set(ex.badge.userData.baseScaleX * f, ex.badge.userData.baseScaleY * f, 1);
      }
    }

    // Update Entry portal destination badges (§2.12.1: shows origin -> live destination exit!)
    for (const [eid, rec] of this.entryBadges) {
      const destId = engine.entryRoutes[eid]?.exitId || '?';
      const txt = engine.map.exits.length > 1 ? `${eid} ${rec.entry.name} → ${destId}` : `${eid} ${rec.entry.name}`;
      if (txt !== rec.lastText) {
        rec.lastText = txt;
        rec.arch.remove(rec.badge);
        this.disposeSprite(rec.badge);
        const nb = makeBadgeSprite(txt, 'rgba(9, 18, 34, 0.9)', rec.entry.color, '#f8fafc', engine.map.exits.length > 1 ? 3.85 : 3.0, 0.8);
        nb.position.set(0, 2.55, 0);
        rec.arch.add(nb);
        rec.badge = nb;
      }
      if (!this._tmpVec) this._tmpVec = new THREE.Vector3();
      rec.badge.getWorldPosition(this._tmpVec);
      const f = Math.min(1.0, Math.max(0.28, this.camera.position.distanceTo(this._tmpVec) / 30));
      rec.badge.scale.set(rec.badge.userData.baseScaleX * f, rec.badge.userData.baseScaleY * f, 1);
    }

    // Update switch nodes visuals
    for (const [k, ns] of engine.nodeStates) {
      const nv = this.nodeVisuals.get(k);
      if (!nv) continue;
      if (ns.isolated) {
        nv.statusMat.color.setHex(ns.sourceType === 'isolator' ? 0xf59e0b : 0x10b981);
        nv.spinner.visible = false;
        nv.cdMesh.visible = false;
        nv.badge.visible = false;
        nv.clampRing.visible = true;
        nv.clampRing.material.color.setHex(ns.sourceType === 'isolator' ? 0xf59e0b : 0x10b981);
        nv.clampY += (0.24 - nv.clampY) * Math.min(1, dtVisual * 12);
        nv.clampRing.position.y = nv.clampY;
      } else if (ns.cooldown > 0) {
        nv.statusMat.color.setHex(0xf59e0b);
        nv.spinner.visible = true;
        nv.spinner.rotation.z = this.visualTime * 2.4;
        nv.cdMesh.visible = true;
        nv.badge.visible = true;
        nv.clampY += (0.02 - nv.clampY) * Math.min(1, dtVisual * 10);
        nv.clampRing.position.y = nv.clampY;
        if (nv.clampY < 0.05) nv.clampRing.visible = false;
        const sc = 0.85 + (ns.cooldown / 6.0) * 0.25;
        nv.cdMesh.scale.set(sc, sc, 1);
      } else {
        nv.statusMat.color.setHex(0x34d399);
        nv.spinner.visible = true;
        nv.spinner.rotation.z = this.visualTime * 1.2;
        nv.cdMesh.visible = false;
        nv.badge.visible = true;
        nv.clampY += (0.02 - nv.clampY) * Math.min(1, dtVisual * 10);
        nv.clampRing.position.y = nv.clampY;
        if (nv.clampY < 0.05) nv.clampRing.visible = false;
      }
    }

    // Preview routes & placement overlays
    this.updatePreviewOverlays(engine, uiState);

    // Sync Towers
    const aliveTowers = new Set();
    for (const t of engine.towers) {
      aliveTowers.add(t.id);
      const key = `${t.id}_L${t.level}_${t.branch || 'base'}`;
      let rec = this.towerMeshes.get(t.id);
      if (!rec || rec.key !== key) {
        if (rec) {
          this.entityGroup.remove(rec.group);
          this.disposeObjectTree(rec.group);
        }
        const mesh = buildTowerModel(t.kind, t.level, t.branch, t.onNode);
        const bar = createHpBarGroup(1.38);
        bar.position.y = t.level >= 2 ? 2.25 : 1.95;
        mesh.add(bar);
        this.entityGroup.add(mesh);
        rec = { group: mesh, bar, key };
        this.towerMeshes.set(t.id, rec);
      }
      const ch = engine.getTileChar(t.gx, t.gy);
      const baseY = ch === 'P' ? PLATFORM_HEIGHT : 0.08;
      rec.group.position.set(t.x, baseY, t.z);

      const ap = rec.group.userData.animParts;
      if (ap.turret) {
        const targetYaw = t.currentAimYaw !== undefined && t.attackAnim > 0 ? t.currentAimYaw : t.facingYaw;
        ap.turret.rotation.y = targetYaw;
        // Crisp physical barrel kickback recoil along turret facing direction!
        const kick = t.attackAnim > 0 ? Math.sin(Math.min(1, t.attackAnim / 0.25) * Math.PI) * 0.22 : 0;
        ap.turret.position.x = -Math.sin(targetYaw) * kick;
        ap.turret.position.z = -Math.cos(targetYaw) * kick;
      }
      // Subtle mechanical recoil bob on firewall/honeypot/sandbox attack
      const recoilScale = t.attackAnim > 0 && !ap.turret ? 1.0 + Math.sin(Math.min(1, t.attackAnim / 0.35) * Math.PI) * 0.08 : 1.0;
      rec.group.scale.set(recoilScale, 1.0 - (recoilScale - 1.0) * 0.5, recoilScale);
      if (ap.spinA) {
        if (t.kind === 'interceptor' && t.branch === 'suppress') {
          ap.spinA.rotation.z = this.visualTime * (t.encryptTimer > 0 ? 0.1 : (t.attackAnim > 0 ? 18.0 : 2.2));
        } else {
          ap.spinA.rotation.y = this.visualTime * (t.encryptTimer > 0 ? 0.1 : 1.6);
        }
      }
      if (ap.spinB) ap.spinB.rotation.y = -this.visualTime * (t.encryptTimer > 0 ? 0.1 : 1.1);
      if (ap.sweep) ap.sweep.rotation.z = this.visualTime * (t.encryptTimer > 0 ? 0.1 : 2.1);
      if (ap.hover) ap.hover.position.y = (t.kind === 'repair' ? 1.42 : 1.04) + Math.sin(this.visualTime * 2.8 + t.gx) * 0.06;
      if (ap.pulse) {
        const ps = 1.0 + Math.sin(this.visualTime * 3.8 + t.attackAnim * 12) * 0.08;
        ap.pulse.scale.set(ps, ps, ps);
      }
      if (ap.coreMat) {
        ap.coreMat.emissiveIntensity = t.hitFlash > 0 ? 3.2 : (t.encryptTimer > 0 ? 0.3 : 1.45 + Math.sin(this.visualTime * 3) * 0.2);
      }

      const ov = rec.group.userData.overlays;
      ov.shield.visible = t.shield > 0;
      ov.shieldWire.visible = t.shield > 0;
      ov.shieldWire.rotation.y = this.visualTime * 0.8;
      ov.encGroup.visible = t.encryptTimer > 0;
      if (t.encryptTimer > 0) ov.encGroup.rotation.y = this.visualTime * 1.4;

      updateHpBar(rec.bar, this.camera, t.hp / t.maxHp, t.shield / t.maxHp, false);
      rec.bar.visible = t.hp < t.maxHp || t.shield > 0 || uiState?.selectedTower?.id === t.id;

      // Active blocking tether lines (shows exact blocking relationship on field!)
      if (dtVisual > 0 && t.blockCap > 0 && t.blockedIds.length > 0) {
        const tetherCol = t.kind === 'honeypot' ? 0xfbbf24 : 0x38bdf8;
        for (const bid of t.blockedIds) {
          const be = engine.enemies.find((en) => en.id === bid && !en.dead);
          if (be) this.spawnBeam(t.x, baseY + 0.52, t.z, be.x, 0.45, be.z, tetherCol, 0.05, 0.05);
        }
      }

      // Active continuous repair beam tether!
      if (dtVisual > 0 && t.kind === 'repair' && t.encryptTimer <= 0 && t.healTargetsActive.length > 0) {
        for (const aid of t.healTargetsActive) {
          const ally = engine.towers.find((a) => a.id === aid);
          if (ally) {
            this.spawnBeam(t.x, baseY + 1.25, t.z, ally.x, (engine.getTileChar(ally.gx, ally.gy) === 'P' ? PLATFORM_HEIGHT : 0.08) + 0.9, ally.z, 0x34d399, 0.09, 0.06);
          }
        }
      }
    }
    for (const [id, rec] of this.towerMeshes) {
      if (!aliveTowers.has(id)) {
        // Smooth collapse/derez animation instead of popping out instantly!
        this.dyingEffects.push({ group: rec.group, bar: rec.bar, life: 0.38, maxLife: 0.38, isTower: true, startY: rec.group.position.y });
        if (rec.bar) rec.bar.visible = false;
        this.towerMeshes.delete(id);
      }
    }

    // Sync Emergency Isolators
    const aliveIso = new Set();
    for (const iso of engine.isolators) {
      aliveIso.add(iso.id);
      let rec = this.isolatorMeshes.get(iso.id);
      if (!rec) {
        const mesh = buildIsolatorModel();
        const bar = createHpBarGroup(1.3);
        bar.position.y = 1.95;
        mesh.add(bar);
        const timerBadge = makeBadgeSprite(`${Math.ceil(iso.timer)}s`, 'rgba(20, 14, 4, 0.88)', '#f59e0b', '#fef3c7', 1.15, 0.46, true);
        timerBadge.position.y = 2.38;
        mesh.add(timerBadge);
        this.entityGroup.add(mesh);
        rec = { group: mesh, bar, timerBadge, lastSec: Math.ceil(iso.timer) };
        this.isolatorMeshes.set(iso.id, rec);
      }
      const curSec = Math.ceil(iso.timer);
      if (curSec !== rec.lastSec) {
        rec.lastSec = curSec;
        rec.group.remove(rec.timerBadge);
        this.disposeSprite(rec.timerBadge);
        rec.timerBadge = makeBadgeSprite(`${Math.max(0, curSec)}s`, 'rgba(20, 14, 4, 0.88)', '#f59e0b', '#fef3c7', 1.15, 0.46, true);
        rec.timerBadge.position.y = 2.38;
        rec.group.add(rec.timerBadge);
      }
      rec.group.position.set(iso.x, 0.08, iso.z);
      rec.group.rotation.z = iso.hitFlash > 0 ? Math.sin(this.visualTime * 70) * 0.14 : 0;
      rec.group.userData.beacon.rotation.y = this.visualTime * 2.4;
      rec.group.userData.beacon.position.y = 1.28 + Math.sin(this.visualTime * 4) * 0.08;
      rec.group.userData.beacon.material.emissiveIntensity = iso.hitFlash > 0 ? 3.8 : 1.5;
      updateHpBar(rec.bar, this.camera, iso.hp / iso.maxHp, 0, false);
    }
    for (const [id, rec] of this.isolatorMeshes) {
      if (!aliveIso.has(id)) {
        this.entityGroup.remove(rec.group);
        this.disposeObjectTree(rec.group);
        this.isolatorMeshes.delete(id);
      }
    }

    // Sync Enemies & Bosses
    const aliveEnemies = new Set();
    for (const e of engine.enemies) {
      aliveEnemies.add(e.id);
      let rec = this.enemyMeshes.get(e.id);
      if (!rec) {
        const mesh = buildEnemyModel(e.type);
        const bar = createHpBarGroup(e.isBoss ? 2.8 : 1.1);
        bar.position.y = e.isBoss ? 3.2 : (e.flying ? 0.9 : 1.72);
        mesh.add(bar);
        // Ground shadow ring for flying enemies!
        let dropLine = null;
        if (e.flying) {
          dropLine = new THREE.Group();
          const groundRing = new THREE.Mesh(
            new THREE.RingGeometry(0.4, 0.56, 20),
            new THREE.MeshBasicMaterial({ color: 0xec4899, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
          );
          groundRing.rotation.x = -Math.PI / 2;
          groundRing.position.y = 0.09;
          const plumb = new THREE.Mesh(
            new THREE.CylinderGeometry(0.025, 0.025, FLY_HEIGHT - 0.1, 4),
            new THREE.MeshBasicMaterial({ color: 0xec4899, transparent: true, opacity: 0.32 })
          );
          plumb.position.y = FLY_HEIGHT * 0.5;
          dropLine.add(groundRing, plumb);
          this.entityGroup.add(dropLine);
        }
        this.entityGroup.add(mesh);
        rec = { group: mesh, bar, dropLine };
        this.enemyMeshes.set(e.id, rec);
      }
      const bob = e.flying ? Math.sin(this.visualTime * 4 + e.walkPhase) * 0.14 : (e.isBoss ? Math.sin(this.visualTime * 2) * 0.08 : 0);
      const hitBounce = e.hitFlash > 0 ? Math.sin((e.hitFlash / 0.16) * Math.PI) * 0.14 : 0;
      const lunge = e.attackAnim > 0 ? Math.sin(Math.min(1, e.attackAnim / 0.35) * Math.PI) * 0.24 : 0;
      rec.group.position.set(e.x + Math.sin(e.facingYaw) * lunge, (e.flying ? FLY_HEIGHT : 0.08) + bob + hitBounce, e.z + Math.cos(e.facingYaw) * lunge);
      rec.group.rotation.y = e.facingYaw;
      rec.group.rotation.z = e.hitFlash > 0 ? Math.sin(this.visualTime * 60) * 0.16 : 0;
      if (rec.dropLine) rec.dropLine.position.set(e.x, 0, e.z);

      const ap = rec.group.userData.animParts;
      if (e.type === 'worm') {
        ap.segments.forEach((seg, i) => {
          seg.position.x = Math.sin(e.walkPhase * 1.4 - i * 0.75) * 0.08;
          seg.position.y = Math.abs(Math.sin(e.walkPhase * 1.4 - i * 0.6)) * 0.06;
        });
      } else if (e.type === 'trojan') {
        if (e.revealed && rec.wasDisguised) {
          rec.unfoldTimer = 0.36;
          rec.wasDisguised = false;
        }
        if (!e.revealed) rec.wasDisguised = true;
        if (ap.disguisedMesh) ap.disguisedMesh.visible = !e.revealed;
        if (ap.revealedGroup) {
          ap.revealedGroup.visible = e.revealed;
          if (rec.unfoldTimer > 0) {
            rec.unfoldTimer = Math.max(0, rec.unfoldTimer - dtVisual);
            const p = 1 - rec.unfoldTimer / 0.36;
            const sc = 0.45 + Math.sin(p * Math.PI * 0.68) * 0.72;
            ap.revealedGroup.scale.set(sc, sc, sc);
          } else {
            ap.revealedGroup.scale.set(1, 1, 1);
          }
        }
        if (!e.revealed && ap.disguisedMesh) {
          ap.disguisedMesh.rotation.y = this.visualTime * 1.6 + e.walkPhase;
        }
      } else if (e.type === 'flooder' || e.type === 'packer' || e.type === 'wankui' || e.type === 'mirage') {
        ap.pods.forEach((p, idx) => {
          const ang = p.baseAngle + this.visualTime * (e.attackAnim > 0 ? 3.8 : 1.5);
          p.mesh.position.set(Math.cos(ang) * p.radius, p.baseY + Math.sin(this.visualTime * 3 + idx) * 0.07, Math.sin(ang) * p.radius);
          if (p.faceOut) p.mesh.rotation.y = -ang + Math.PI / 2;
        });
        if (ap.ringA) {
          if (e.type === 'wankui') ap.ringA.rotation.z = this.visualTime * 1.4;
          else ap.ringA.rotation.y = this.visualTime * 1.8;
        }
        if (ap.ringB) {
          ap.ringB.rotation.z = -this.visualTime * 1.4;
          ap.ringB.rotation.x = 0.85 + Math.sin(this.visualTime * 0.7) * 0.35;
        }
        if (e.type === 'wankui') {
          ap.segments.forEach((leg, i) => {
            leg.rotation.x = Math.sin(e.walkPhase + i * Math.PI * 0.5) * 0.25;
          });
        }
      } else if (e.type === 'ransomware') {
        if (ap.ringA) ap.ringA.rotation.y = this.visualTime * 2.1;
      } else if (e.type === 'rogueap') {
        if (ap.ringA) ap.ringA.rotation.y = this.visualTime * 4.5;
        if (ap.ringB) {
          const s = 0.8 + ((this.visualTime * 1.4) % 1.0) * 0.85;
          ap.ringB.scale.set(s, s, 1);
          ap.ringB.material.opacity = 1.0 - ((this.visualTime * 1.4) % 1.0);
        }
      } else if (e.type === 'zheying') {
        const cloakAlpha = e.bossPhase === 1 && !e.revealed ? 0.38 + Math.sin(this.visualTime * 5) * 0.1 : 1.0;
        for (const m of ap.cloakMats) m.opacity = cloakAlpha;
        ap.wings.forEach((w) => {
          const spread = e.bossPhase >= 2 ? 0.22 : -0.15;
          w.mesh.rotation.z = w.side * (0.42 - w.idx * 0.18 + spread + Math.sin(this.visualTime * 3.5 + w.idx) * 0.08);
        });
        if (ap.ringA) ap.ringA.rotation.z = this.visualTime * 1.4;
        if (ap.ringB) ap.ringB.rotation.z = -this.visualTime * 0.9;
      }

      if (ap.coreMat) {
        ap.coreMat.emissiveIntensity = e.hitFlash > 0 ? 3.8 : 1.55;
      }
      if (ap.shieldBubble) ap.shieldBubble.visible = e.shield > 0;
      if (ap.snareRing) ap.snareRing.visible = e.snaredTimer > 0;
      if (ap.vulnRing) ap.vulnRing.visible = e.vulnTimer > 0;
      if (ap.slowRing) {
        const isSuppressed = e.suppressedTimer > 0;
        const onLegacySlow = !e.flying && engine.isTileLegacy(Math.round(e.gx), Math.round(e.gy));
        const showSlow = isSuppressed || e.slowTimer > 0 || onLegacySlow;
        ap.slowRing.visible = showSlow;
        if (showSlow) {
          ap.slowRing.material.color.setHex(isSuppressed ? 0x67e8f9 : 0xfbbf24);
          ap.slowRing.rotation.z = this.visualTime * (isSuppressed ? -2.4 : -1.1);
        }
      }

      // Show honeypot lure tether
      if (dtVisual > 0 && e.luredByTowerId) {
        const ht = engine.towers.find((t) => t.id === e.luredByTowerId);
        if (ht) this.spawnBeam(ht.x, 0.95, ht.z, e.x, 0.55, e.z, 0xfbbf24, 0.045, 0.05);
      }

      updateHpBar(rec.bar, this.camera, e.hp / e.maxHp, e.maxShield > 0 ? e.shield / e.maxShield : 0, true);
      rec.bar.visible = e.isBoss || e.hp < e.maxHp || e.shield > 0;
    }
    for (const [id, rec] of this.enemyMeshes) {
      if (!aliveEnemies.has(id)) {
        // Smooth spin-shrink collapse exit animation!
        this.dyingEffects.push({ group: rec.group, life: 0.32, maxLife: 0.32, isTower: false, startY: rec.group.position.y });
        if (rec.bar) rec.bar.visible = false;
        if (rec.dropLine) {
          this.entityGroup.remove(rec.dropLine);
          this.disposeObjectTree(rec.dropLine);
        }
        this.enemyMeshes.delete(id);
      }
    }

    // Sync Projectiles (distinct silhouettes per weapon + proper GPU disposal!)
    const aliveProj = new Set();
    for (const p of engine.projectiles) {
      aliveProj.add(p.id);
      let mesh = this.projMeshes.get(p.id);
      if (!mesh) {
        const color = p.kind === 'encrypt' ? 0xf43f5e : (p.kind === 'suppress' ? 0x67e8f9 : 0x38bdf8);
        const geom = p.kind === 'encrypt'
          ? new THREE.OctahedronGeometry(0.2, 0)
          : (p.kind === 'suppress' ? new THREE.TorusGeometry(0.16, 0.045, 6, 12) : new THREE.BoxGeometry(0.11, 0.11, 0.56));
        mesh = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({ color }));
        mesh.userData = { kind: p.kind, prevX: p.x, prevY: p.y, prevZ: p.z };
        this.entityGroup.add(mesh);
        this.projMeshes.set(p.id, mesh);
      }
      const dx = p.x - mesh.userData.prevX;
      const dy = p.y - mesh.userData.prevY;
      const dz = p.z - mesh.userData.prevZ;
      mesh.position.set(p.x, p.y, p.z);
      if (p.kind === 'encrypt') {
        mesh.rotation.x = this.visualTime * 6;
        mesh.rotation.y = this.visualTime * 5;
      } else if (p.kind === 'suppress') {
        mesh.rotation.z = this.visualTime * 9;
        mesh.rotation.x = Math.PI * 0.5;
      } else if (Math.hypot(dx, dy, dz) > 0.001) {
        mesh.lookAt(p.x + dx, p.y + dy, p.z + dz);
      }
      mesh.userData.prevX = p.x;
      mesh.userData.prevY = p.y;
      mesh.userData.prevZ = p.z;
    }
    for (const [id, mesh] of this.projMeshes) {
      if (!aliveProj.has(id)) {
        this.entityGroup.remove(mesh);
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) mesh.material.dispose();
        this.projMeshes.delete(id);
      }
    }

    // Sync Temp Links (downgrade, blackhole, lock)
    const aliveTL = new Set();
    for (const tl of engine.tempLinks) {
      aliveTL.add(tl.id);
      let grp = this.tempLinkMeshes.get(tl.id);
      if (!grp) {
        grp = new THREE.Group();
        if (tl.kind === 'downgrade') {
          const disc = new THREE.Mesh(
            new THREE.RingGeometry(tl.radius * TILE_SIZE * 0.85, tl.radius * TILE_SIZE, 36),
            new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false })
          );
          disc.rotation.x = -Math.PI / 2;
          disc.position.set(tl.x, 0.2, tl.z);
          grp.add(disc);
          for (const tk of tl.tiles) {
            const [tx, ty] = tk.split(',').map(Number);
            const wp = tileToWorld(engine.map, tx, ty);
            const ov = new THREE.Mesh(
              new THREE.PlaneGeometry(TILE_SIZE * 0.92, TILE_SIZE * 0.92),
              new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.28, depthWrite: false })
            );
            ov.rotation.x = -Math.PI / 2;
            ov.position.set(wp.x, 0.14, wp.z);
            grp.add(ov);
          }
        } else if (tl.kind === 'blackhole') {
          // Multi-ring swirling gravitational-mirror vortex for 蜃楼 伪路由黑洞!
          const vortex = new THREE.Mesh(
            new THREE.TorusGeometry(0.84, 0.16, 12, 28),
            new THREE.MeshStandardMaterial({ color: 0x7e22ce, emissive: 0xa855f7, emissiveIntensity: 1.25, metalness: 0.6, roughness: 0.2 })
          );
          vortex.rotation.x = Math.PI / 2;
          vortex.position.set(tl.x, 0.42, tl.z);
          const outer = new THREE.Mesh(
            new THREE.TorusGeometry(1.12, 0.055, 8, 6),
            new THREE.MeshBasicMaterial({ color: 0xd8b4fe, transparent: true, opacity: 0.82 })
          );
          outer.rotation.x = Math.PI / 2;
          outer.position.set(tl.x, 0.46, tl.z);
          const tilted = new THREE.Mesh(
            new THREE.TorusGeometry(0.95, 0.04, 8, 24),
            new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 })
          );
          tilted.position.set(tl.x, 0.72, tl.z);
          tilted.rotation.x = 0.75;
          const pit = new THREE.Mesh(
            new THREE.CircleGeometry(0.74, 24),
            new THREE.MeshBasicMaterial({ color: 0x05020a })
          );
          pit.rotation.x = -Math.PI / 2;
          pit.position.set(tl.x, 0.4, tl.z);
          grp.add(vortex, outer, tilted, pit);
          grp.userData.vortex = vortex;
          grp.userData.outerRing = outer;
          grp.userData.tiltedRing = tilted;
        } else if (tl.kind === 'lock') {
          // Industrial armored lockdown cage with dark steel bars + pulsing crimson energy core
          const innerCore = new THREE.Mesh(
            new THREE.BoxGeometry(TILE_SIZE * 0.78, 1.18, TILE_SIZE * 0.78),
            new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0xe11d48, emissiveIntensity: 0.85, transparent: true, opacity: 0.62, metalness: 0.6, roughness: 0.3 })
          );
          innerCore.position.set(tl.x, 0.62, tl.z);
          grp.add(innerCore);
          const barMat = new THREE.MeshStandardMaterial({ color: 0x1f191a, metalness: 0.82, roughness: 0.28 });
          for (const by of [0.16, 0.64, 1.14]) {
            const band = new THREE.Mesh(new THREE.BoxGeometry(TILE_SIZE * 0.96, 0.14, TILE_SIZE * 0.96), barMat);
            band.position.set(tl.x, by, tl.z);
            grp.add(band);
          }
          for (const [cx, cz] of [[-0.86, -0.86], [0.86, -0.86], [-0.86, 0.86], [0.86, 0.86]]) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.32, 0.18), barMat);
            post.position.set(tl.x + cx, 0.66, tl.z + cz);
            grp.add(post);
          }
          const edgeBox = new THREE.BoxGeometry(TILE_SIZE * 0.98, 1.36, TILE_SIZE * 0.98);
          const topEdges = new THREE.LineSegments(
            new THREE.EdgesGeometry(edgeBox),
            new THREE.LineBasicMaterial({ color: 0xfb7185 })
          );
          edgeBox.dispose();
          topEdges.position.set(tl.x, 0.68, tl.z);
          grp.add(topEdges);
        }
        const badgeColor = tl.kind === 'downgrade' ? '#fbbf24' : (tl.kind === 'blackhole' ? '#c084fc' : '#fb7185');
        const label = tl.kind === 'downgrade' ? '降级' : (tl.kind === 'blackhole' ? '黑洞' : '锁死');
        const timerSprite = makeBadgeSprite(`${label} ${Math.ceil(tl.timer)}s`, 'rgba(10, 14, 24, 0.88)', badgeColor, '#f8fafc', 1.8, 0.5, true);
        timerSprite.position.set(tl.x, tl.kind === 'lock' ? 1.95 : (tl.kind === 'blackhole' ? 1.68 : 1.05), tl.z);
        grp.add(timerSprite);
        grp.userData.timerSprite = timerSprite;
        grp.userData.lastSec = Math.ceil(tl.timer);
        grp.userData.badgeColor = badgeColor;
        grp.userData.label = label;
        this.entityGroup.add(grp);
        this.tempLinkMeshes.set(tl.id, grp);
      }
      const curTlSec = Math.ceil(tl.timer);
      if (curTlSec !== grp.userData.lastSec) {
        grp.userData.lastSec = curTlSec;
        grp.remove(grp.userData.timerSprite);
        this.disposeSprite(grp.userData.timerSprite);
        const ts = makeBadgeSprite(`${grp.userData.label} ${Math.max(0, curTlSec)}s`, 'rgba(10, 14, 24, 0.88)', grp.userData.badgeColor, '#f8fafc', 1.8, 0.5, true);
        ts.position.set(tl.x, tl.kind === 'lock' ? 1.95 : (tl.kind === 'blackhole' ? 1.68 : 1.05), tl.z);
        grp.add(ts);
        grp.userData.timerSprite = ts;
      }
      if (grp.userData.vortex) grp.userData.vortex.rotation.z = this.visualTime * 3.2;
      if (grp.userData.outerRing) grp.userData.outerRing.rotation.z = -this.visualTime * 1.9;
      if (grp.userData.tiltedRing) grp.userData.tiltedRing.rotation.y = this.visualTime * 2.4;
    }
    for (const [id, grp] of this.tempLinkMeshes) {
      if (!aliveTL.has(id)) {
        this.entityGroup.remove(grp);
        this.disposeObjectTree(grp);
        this.tempLinkMeshes.delete(id);
      }
    }

    // Sync Boss Telegraphs (super clear warning rings + beam!)
    const aliveTel = new Set();
    for (const tel of engine.telegraphs) {
      aliveTel.add(tel.id);
      let grp = this.telegraphMeshes.get(tel.id);
      if (!grp) {
        grp = new THREE.Group();
        const col = tel.kind === 'blackhole' ? 0xa855f7 : (tel.kind === 'lock' ? 0xf43f5e : 0xf97316);
        const outer = new THREE.Mesh(
          new THREE.RingGeometry(1.05, 1.28, 28),
          new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
        );
        outer.rotation.x = -Math.PI / 2;
        outer.position.set(tel.x, 0.35, tel.z);
        const inner = new THREE.Mesh(
          new THREE.RingGeometry(0.18, 0.32, 24),
          new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
        );
        inner.rotation.x = -Math.PI / 2;
        inner.position.set(tel.x, 0.38, tel.z);
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.42, 8.0, 12, 1, true),
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false })
        );
        beam.position.set(tel.x, 4.0, tel.z);
        grp.add(outer, inner, beam);
        grp.userData = { outer, inner, beam };
        this.entityGroup.add(grp);
        this.telegraphMeshes.set(tel.id, grp);
      }
      const prog = 1 - Math.max(0, tel.timer / tel.maxTimer);
      const scale = 2.6 - prog * 1.8;
      grp.userData.inner.scale.set(scale, scale, 1);
      grp.userData.outer.material.opacity = 0.55 + Math.sin(this.visualTime * 18) * 0.4;
      grp.userData.beam.rotation.y = this.visualTime * 3.0;
    }
    for (const [id, grp] of this.telegraphMeshes) {
      if (!aliveTel.has(id)) {
        this.entityGroup.remove(grp);
        this.disposeObjectTree(grp);
        this.telegraphMeshes.delete(id);
      }
    }

    // Tick benign normal-traffic micro-packets gliding quietly along active routes
    this.updateNormalTraffic(engine, dtVisual);

    // Render via Composer with Bloom!
    this.composer.render();
    if (forceFlush) this.renderer.getContext().finish();
  }

  updateNormalTraffic(engine, dtVisual) {
    const entries = engine.map.entries;
    const targetCount = entries.length * 3;
    while (this.normalPackets.length < targetCount) {
      const idx = this.normalPackets.length % entries.length;
      const dot = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.12, 0.28),
        new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.52 })
      );
      this.entityGroup.add(dot);
      this.normalPackets.push({
        mesh: dot,
        entryId: entries[idx].id,
        t: (this.normalPackets.length * 0.27) % 1,
        speed: 0.14 + (this.normalPackets.length % 3) * 0.03,
      });
    }
    for (const pk of this.normalPackets) {
      const r = engine.entryRoutes[pk.entryId];
      if (!r || !r.path || r.path.length < 2) { pk.mesh.visible = false; continue; }
      pk.mesh.visible = true;
      pk.t = (pk.t + pk.speed * dtVisual) % 1;
      const f = pk.t * (r.path.length - 1);
      const i0 = Math.floor(f);
      const i1 = Math.min(r.path.length - 1, i0 + 1);
      const frac = f - i0;
      const p0 = tileToWorld(engine.map, r.path[i0].x, r.path[i0].y);
      const p1 = tileToWorld(engine.map, r.path[i1].x, r.path[i1].y);
      pk.mesh.position.set(p0.x + (p1.x - p0.x) * frac, 0.16, p0.z + (p1.z - p0.z) * frac);
      pk.mesh.rotation.y = Math.atan2(p1.x - p0.x, p1.z - p0.z);
    }
  }

  tickEffects(dtVisual) {
    // Tick dying collapse/derez animations
    for (let i = this.dyingEffects.length - 1; i >= 0; i--) {
      const d = this.dyingEffects[i];
      d.life -= dtVisual;
      if (d.life <= 0) {
        this.entityGroup.remove(d.group);
        this.disposeObjectTree(d.group);
        this.dyingEffects.splice(i, 1);
      } else {
        const p = 1 - d.life / d.maxLife;
        const sc = Math.max(0.01, 1 - p * 0.92);
        d.group.scale.set(sc, sc * (d.isTower ? 1 - p * 0.45 : 1), sc);
        d.group.position.y = d.startY - p * (d.isTower ? 0.55 : 0.35);
        d.group.rotation.y += dtVisual * (d.isTower ? 1.5 : 8.5);
        if (d.isTower) d.group.rotation.z = p * 0.45;
      }
    }
    // Update FX beams, rings, particles independently so videoExport stepping never piles them up!
    for (let i = this.activeBeams.length - 1; i >= 0; i--) {
      const b = this.activeBeams[i];
      b.life -= dtVisual;
      if (b.life <= 0) {
        this.fxGroup.remove(b.mesh);
        b.mesh.geometry.dispose();
        b.mesh.material.dispose();
        this.activeBeams.splice(i, 1);
      } else {
        b.mesh.material.opacity = b.life / b.maxLife;
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dtVisual;
      if (r.life <= 0) {
        this.fxGroup.remove(r.mesh);
        r.mesh.geometry.dispose();
        r.mesh.material.dispose();
        this.rings.splice(i, 1);
      } else {
        const t = 1 - r.life / r.maxLife;
        const sc = 0.35 + t * r.maxRadius;
        r.mesh.scale.set(sc, sc, 1);
        r.mesh.material.opacity = (1 - t) * 0.9;
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dtVisual;
      if (p.life <= 0) {
        this.fxGroup.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
      } else {
        p.vy -= 12 * dtVisual;
        p.mesh.position.x += p.vx * dtVisual;
        p.mesh.position.y = Math.max(0.08, p.mesh.position.y + p.vy * dtVisual);
        p.mesh.position.z += p.vz * dtVisual;
        p.mesh.rotation.x += dtVisual * 7;
        p.mesh.rotation.y += dtVisual * 5;
        p.mesh.material.opacity = p.life / p.maxLife;
      }
    }
  }
}
