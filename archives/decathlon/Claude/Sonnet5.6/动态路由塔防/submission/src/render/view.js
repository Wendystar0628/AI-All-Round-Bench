// Owns the WebGL renderer and composes the battlefield from its layers.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { parseMap } from '../sim/routing.js';
import { THEMES, TILE } from './themes.js';
import { clock } from './materials.js';
import { buildTerrain, tileWorld } from './terrain.js';
import { buildLandmarks } from './landmarks.js';
import { buildBackdrop } from './backdrop.js';
import { CameraRig } from './camera.js';
import { EntityLayer } from './entities.js';
import { FxLayer } from './fx.js';
import { OverlayLayer } from './overlays.js';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uDanger: { value: 0 }, uTime: clock, uFlash: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uDanger, uTime, uFlash; varying vec2 vUv;
    void main(){
      vec2 d = vUv - 0.5;
      vec4 c = texture2D(tDiffuse, vUv);
      if (uFlash > 0.0) {
        vec2 off = d * 0.0045 * uFlash;
        c.r = texture2D(tDiffuse, vUv + off).r;
        c.b = texture2D(tDiffuse, vUv - off).b;
      }
      float v = smoothstep(0.92, 0.32, length(d * vec2(0.92, 1.0)));
      c.rgb *= mix(0.62, 1.0, v);
      c.rgb = mix(c.rgb, vec3(0.9, 0.05, 0.18), (1.0 - v) * uDanger * (0.55 + 0.25*sin(uTime*5.0)));
      // gentle contrast and cool shadows
      c.rgb = mix(c.rgb, c.rgb*c.rgb*(3.0 - 2.0*c.rgb), 0.16);
      gl_FragColor = c;
    }`,
};

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.5, 700);
    this.rig = new CameraRig(this.camera);
    this.size = { w: 1280, h: 720 };
    this.world = null;
    this.time = 0;
    this.env = this.buildEnvironment();
    this.buildComposer(1280, 720);
    this.raycaster = new THREE.Raycaster();
    this.hudScene = new THREE.Scene();
    this.danger = 0;
    this.flash = 0;
  }

  buildEnvironment() {
    // Procedural studio lighting for metal reflections.
    const scene = new THREE.Scene();
    const room = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `varying vec3 vD; void main(){
        vec3 col = mix(vec3(0.02,0.025,0.05), vec3(0.16,0.22,0.36), smoothstep(-0.3, 0.8, vD.y));
        col += vec3(0.5,0.6,0.9) * pow(max(0.0, 1.0 - abs(vD.y - 0.12)*7.0), 2.0) * 0.45;
        gl_FragColor = vec4(col, 1.0);
      }`,
    }));
    scene.add(room);
    const panel = (color, intensity, pos, w, h) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      scene.add(m);
    };
    panel(0xfff0dc, 3.2, [-8, 11, 6], 7, 7);
    panel(0x6fa8ff, 2.2, [11, 4, -6], 3, 10);
    panel(0xc58cff, 1.4, [-10, 2, -8], 9, 2);
    panel(0xffffff, 1.6, [2, 14, -2], 9, 3);
    const pm = new THREE.PMREMGenerator(this.renderer);
    const tex = pm.fromScene(scene, 0.04).texture;
    pm.dispose();
    return tex;
  }

  buildComposer(w, h) {
    this.composer?.dispose();
    const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.renderPass = new RenderPass(new THREE.Scene(), this.camera);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.34, 0.4, 1.02);
    this.output = new OutputPass();
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.output);
    this.composer.addPass(this.grade);
    if (this.world) this.renderPass.scene = this.world.scene;
  }

  resize(w, h) {
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.syncViewport();
  }

  syncViewport() {
    if (!this.world) return;
    this.world.fx.viewportHeight = this.size.h;
    this.world.overlays.setViewport(this.size.w, this.size.h);
  }

  /** Build all static and dynamic layers for a map. */
  setMap(map) {
    this.disposeWorld();
    const grid = parseMap(map);
    const theme = THEMES[map.theme];
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(theme.skyTop);
    scene.fog = new THREE.Fog(theme.fog, 75, 230);
    scene.environment = this.env;
    scene.environmentIntensity = 0.85;

    const hemi = new THREE.HemisphereLight(theme.hemiSky, theme.hemiGround, theme.hemiI);
    const sun = new THREE.DirectionalLight(theme.sun, theme.sunI);
    sun.position.set(-16, 30, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    const half = (Math.max(grid.W, grid.H) * TILE) / 2 + 3;
    const sc = sun.shadow.camera;
    sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 5; sc.far = 80;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 2;
    const fill = new THREE.DirectionalLight(theme.fill, theme.fillI);
    fill.position.set(20, 9, -18);
    scene.add(hemi, sun, sun.target, fill);

    const terrain = buildTerrain(map, grid);
    const landmarks = buildLandmarks(map, grid);
    const backdrop = buildBackdrop(map, grid);
    scene.add(terrain.group, landmarks.group, backdrop.group);
    const hud = new THREE.Group();
    this.hudScene.add(hud);
    const fx = new FxLayer(scene, grid, hud);
    const entities = new EntityLayer(scene, grid, fx);
    const overlays = new OverlayLayer(scene, map, grid, hud);
    overlays.terrain = terrain;
    this.world = { map, grid, theme, scene, hud, terrain, landmarks, backdrop, fx, entities, overlays };
    this.syncViewport();
    this.renderPass.scene = scene;
    this.danger = 0;
    this.flash = 0;
    return this.world;
  }

  disposeWorld() {
    if (!this.world) return;
    const seen = new Set();
    this.hudScene.remove(this.world.hud);
    this.world.hud.traverse((o) => { if (o.isSprite) { o.material.map?.dispose(); o.material.dispose(); } });
    this.world.scene.traverse((o) => {
      if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (seen.has(m)) continue;
        seen.add(m);
        m.map?.dispose();
        m.dispose();
      }
    });
    this.world.scene.traverse((o) => o.shadow?.map?.dispose());
    this.world = null;
  }

  fit(insets, snap = true) {
    if (!this.world) return;
    const { grid } = this.world;
    this.rig.fit((grid.W * TILE) / 2 + 0.2, (grid.H * TILE) / 2 + 0.2, insets, this.size, snap);
  }

  /** Forward simulation events to every visual layer. */
  handle(events, game) {
    const w = this.world;
    if (!w) return;
    for (const ev of events) {
      w.entities.handle(ev, game);
      w.fx.handle(ev, game, w);
      w.overlays.handle(ev, game);
      if (ev.type === 'leak') { w.landmarks.hit(ev.tile); this.flash = Math.max(this.flash, 0.8); }
      if (ev.type === 'boss' || ev.type === 'phase') this.flash = Math.max(this.flash, 1);
      if (ev.type === 'surge' || ev.type === 'storm' || ev.type === 'payload') this.flash = Math.max(this.flash, 0.55);
    }
  }

  /**
   * dt: seconds of battle time that passed (0 while paused);
   * ambient: seconds used for scenery animation.
   */
  update(game, dt, ambient) {
    const w = this.world;
    if (!w) return;
    this.time += ambient;
    clock.value = this.time;
    w.terrain.update(ambient, this.time);
    w.landmarks.update(ambient, this.time);
    w.backdrop.update(ambient, this.time);
    if (game) {
      w.landmarks.setIntegrity(game.integrity / game.maxIntegrity);
      w.entities.update(game, dt, this.time, ambient);
      w.overlays.update(game, dt, this.time, this.camera, w.entities, ambient);
      const boss = game.enemies.some((e) => e.boss);
      const low = game.integrity / game.maxIntegrity < 0.35;
      this.danger = low ? 0.55 : boss ? 0.18 : 0;
    }
    w.fx.update(dt, this.time, game, w, this.camera);
    this.flash = Math.max(0, this.flash - (dt || ambient) * 2.2);
    this.grade.uniforms.uDanger.value = this.danger;
    this.grade.uniforms.uFlash.value = this.flash;
  }

  render() {
    if (!this.world) return;
    this.composer.render();
    // labels, health bars and status icons stay crisp on top of the graded image
    const r = this.renderer;
    r.autoClear = false;
    r.setRenderTarget(null);
    r.clearDepth();
    r.render(this.hudScene, this.camera);
    r.autoClear = true;
  }

  // ------------------------------------------------------------ picking
  ray(sx, sy) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((sx - r.left) / r.width) * 2 - 1, -((sy - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster.ray;
  }

  pickTile(sx, sy) {
    const w = this.world;
    if (!w) return -1;
    const ray = this.ray(sx, sy);
    const { grid } = w;
    const at = (y) => {
      if (Math.abs(ray.direction.y) < 1e-4) return -1;
      const t = (y - ray.origin.y) / ray.direction.y;
      if (t < 0) return -1;
      const x = ray.origin.x + ray.direction.x * t, z = ray.origin.z + ray.direction.z * t;
      const gx = Math.floor(x / TILE + grid.W / 2), gz = Math.floor(z / TILE + grid.H / 2);
      if (gx < 0 || gz < 0 || gx >= grid.W || gz >= grid.H) return -1;
      return gz * grid.W + gx;
    };
    const high = at(0.62);
    if (high >= 0 && grid.type[high] === 'platform') return high;
    const low = at(0.02);
    if (low >= 0 && grid.type[low] !== 'void') return low;
    return high >= 0 && grid.type[high] !== 'void' ? high : -1;
  }

  /** Screen position (CSS pixels) of a world point. */
  project(v) {
    const r = this.canvas.getBoundingClientRect();
    const p = v.clone().project(this.camera);
    return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height, behind: p.z > 1 };
  }

  tileScreen(tile, y = 0) {
    const { grid } = this.world;
    const p = tileWorld(grid, tile % grid.W, (tile / grid.W) | 0);
    p.y = y || (grid.type[tile] === 'platform' ? 0.62 : 0.05);
    return this.project(p);
  }
}
