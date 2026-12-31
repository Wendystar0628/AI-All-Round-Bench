// 灯光和影子。环境是一间影棚：天、地、远处三段亮度，加几块柔光箱和遮光板，金属上的亮带和暗带来自它们。
import * as THREE from 'three';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';

/**
 * sky、horizon、floor 是三段的亮度和颜色，panels 每块：dir 朝向，along 长边的方向，size [长, 宽] 的一半，soft 边缘虚化，power 亮度，负数是遮光板。
 * key 是主灯 { dir, color, power }，投影子；fill 是不分方向的补光；env 是环境反射的强度。
 */
export const STUDIO = {
  metal: {
    sky: ['#eef3fb', 0.5], horizon: ['#dfe8f6', 0.62], floor: ['#c9d6ea', 0.34], env: 1.05,
    panels: [
      { dir: [-0.15, 1, 0.5], along: [1, 0, 0], size: [1.9, 0.27], power: 5.2, soft: 0.1 },
      { dir: [-1, 0.3, 0.45], along: [0, 1, 0], size: [1, 0.2], power: 4, soft: 0.12 },
      { dir: [1, 0.28, 0.4], along: [0, 1, 0], size: [1, 0.18], power: 3.4, soft: 0.12 },
      { dir: [0, 0.06, 1], along: [1, 0, 0], size: [2.6, 0.05], power: 2.6, soft: 0.08 },
      { dir: [0.1, 0.62, 1], along: [1, 0, 0], size: [2, 0.16], power: -0.6, soft: 0.2 },
      { dir: [0, -0.22, 1], along: [1, 0, 0], size: [2, 0.13], power: -0.32, soft: 0.2 },
      { dir: [-0.5, -0.4, 1], along: [1, 0, 0], size: [0.7, 0.2], power: 0.8, soft: 0.5 },
    ],
    key: { dir: [-0.5, 1, 0.72], color: '#ffffff', power: 1.5 }, fill: ['#eaf1ff', '#b9c8e6', 0.35],
  },
  day: {
    sky: ['#f6f9ff', 1], horizon: ['#e6eefb', 0.9], floor: ['#cfdcf4', 0.62], env: 0.62,
    panels: [
      { dir: [-0.4, 1, 0.5], along: [1, 0, 0], size: [0.9, 0.6], power: 1.7, soft: 0.5 },
      { dir: [1, 0.4, 0.3], along: [0, 1, 0], size: [0.8, 0.25], power: 0.9, soft: 0.4 },
    ],
    key: { dir: [-0.55, 1.1, 0.85], color: '#fffdf6', power: 2.1 }, fill: ['#ffffff', '#b8c7ea', 1.05],
  },
};

const FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 sky, horizon, ground;
uniform vec3 pDir[8], pAlong[8];
uniform vec4 pSize[8];
void main() {
  vec3 d = normalize(vDir);
  vec3 c = mix(horizon, d.y > 0. ? sky : ground, smoothstep(0., .55, abs(d.y)));
  for (int i = 0; i < 8; i++) {
    if (pSize[i].w == 0.) continue;
    vec3 n = normalize(pDir[i]);
    float z = dot(d, n);
    if (z <= .02) continue;
    vec3 u = normalize(pAlong[i] - n * dot(pAlong[i], n)), w = cross(n, u);
    vec2 q = abs(vec2(dot(d, u), dot(d, w)) / z);
    float s = pSize[i].z, a = (1. - smoothstep(pSize[i].x - s, pSize[i].x + s, q.x)) * (1. - smoothstep(pSize[i].y - s * .6, pSize[i].y + s * .6, q.y));
    c = pSize[i].w > 0. ? c + a * pSize[i].w : c * (1. + a * pSize[i].w);
  }
  gl_FragColor = vec4(max(c, 0.), 1.);
}`;

export function studio(s, o) {
  const { renderer, scene } = s;
  const tone = ([c, k]) => new THREE.Color(c).multiplyScalar(k);
  const pad = Array.from({ length: 8 }, (_, i) => o.panels[i]);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
    uniforms: {
      sky: { value: tone(o.sky) }, horizon: { value: tone(o.horizon) }, ground: { value: tone(o.floor) },
      pDir: { value: pad.map((p) => new THREE.Vector3(...(p?.dir ?? [0, 1, 0]))) },
      pAlong: { value: pad.map((p) => new THREE.Vector3(...(p?.along ?? [1, 0, 0]))) },
      pSize: { value: pad.map((p) => new THREE.Vector4(...(p?.size ?? [1, 1]), p?.soft ?? 0.1, p?.power ?? 0)) },
    },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: FRAG,
  });
  const room = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), m);
  room.add(ball);
  const maker = new THREE.PMREMGenerator(renderer);
  scene.environment?.dispose?.();
  scene.environment = maker.fromScene(room, 0, 0.1, 100).texture;
  scene.environmentIntensity = o.env;
  maker.dispose();
  ball.geometry.dispose();
  m.dispose();
  for (const l of s.lamps ?? []) l.removeFromParent();
  const key = new THREE.DirectionalLight(o.key.color, o.key.power), sun = new THREE.HemisphereLight(...o.fill);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 5;
  key.shadow.normalBias = 0.02;
  key.userData.dir = new THREE.Vector3(...o.key.dir).normalize();
  scene.add(key, key.target, sun);
  s.lamps = [key, key.target, sun];
  // 影子的范围：以 at 为中心、半径 r 的一块。不写就跟着镜头取景
  const reach = (at = s.home.at, r = s.home.tall) => {
    key.target.position.copy(Array.isArray(at) ? new THREE.Vector3(...at) : at);
    key.position.copy(key.target.position).addScaledVector(key.userData.dir, r * 3);
    Object.assign(key.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: r * 0.5, far: r * 6 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = r / 700;
    s.wake();
  };
  reach();
  return { key, sun, reach };
}

/**
 * 地面。y 高度，shade 投影的浓度，contact 接触影的浓度，at 和 size 是接触影的中心和 [宽, 深]，height 是离地多高以内的东西算进接触影，blur 虚化。
 * 物体不动时接触影只画一次，动了调用 floor.touch()；一直在动写 live: true。
 */
export function createFloor(s, { y = 0, shade = 0.16, contact = 0.5, at = [0, 0], size = [10, 10], height, blur = 2.4, color = '#1d3a78', live = false, detail = 512 } = {}) {
  const group = new THREE.Group();
  group.position.set(at[0], y, at[1]);
  s.scene.add(group);
  const big = Math.max(...size) * 4;
  const cast = new THREE.Mesh(new THREE.PlaneGeometry(big, big).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color, opacity: shade, depthWrite: false }));
  cast.receiveShadow = true;
  cast.renderOrder = -2;
  if (shade) group.add(cast);
  if (!contact) return { group, cast, update() {}, touch() {} };
  const tall = height ?? Math.max(...size) * 0.35;
  const [w, d] = size, tw = Math.round(detail * Math.min(1, w / d)), th = Math.round(detail * Math.min(1, d / w));
  const make = () => new THREE.WebGLRenderTarget(tw, th, { type: THREE.HalfFloatType });
  const a = make(), b = make();
  const plane = new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2);
  const view = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: a.texture, transparent: true, opacity: contact, depthWrite: false, toneMapped: false, color }));
  view.scale.y = -1;
  view.renderOrder = -1;
  group.add(view);
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0, tall);
  cam.rotation.x = Math.PI / 2;
  group.add(cam);
  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(/gl_FragColor = vec4\( vec3\( 1\.0 - fragCoordZ \), opacity \);/, 'float near = 1. - fragCoordZ; gl_FragColor = vec4(vec3(1.), near * near);');
  };
  Object.assign(depth, { depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const quad = new THREE.Mesh(plane.clone(), null), h = new THREE.ShaderMaterial(HorizontalBlurShader), v = new THREE.ShaderMaterial(VerticalBlurShader);
  h.depthTest = v.depthTest = false;
  quad.visible = false;
  group.add(quad);
  let stale = true;
  const pass = (renderer, from, to, m, r) => {
    quad.material = m;
    m.uniforms.tDiffuse.value = from.texture;
    m.uniforms[m === h ? 'h' : 'v'].value = r / 256;
    renderer.setRenderTarget(to);
    renderer.render(quad, cam);
  };
  const floor = {
    group, cast, view,
    touch: () => ((stale = true), s.wake()),
    update(renderer, scene) {
      if (!stale && !live) return;
      stale = false;
      const hidden = [], was = scene.background, alpha = renderer.getClearAlpha();
      scene.traverse((o) => {
        if (o.visible && (o.userData.noContact || o.isLine || o.isSprite || o.isPoints || o === group)) hidden.push(o), (o.visible = false);
      });
      scene.background = null;
      scene.overrideMaterial = depth;
      renderer.setClearAlpha(0);
      cam.updateMatrixWorld();
      group.updateMatrixWorld();
      const auto = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(a);
      renderer.clear();
      renderer.render(scene, cam);
      scene.overrideMaterial = null;
      quad.visible = true;
      for (const r of [blur, blur * 0.5, blur * 0.25]) {
        pass(renderer, a, b, h, r);
        pass(renderer, b, a, v, r);
      }
      quad.visible = false;
      renderer.setRenderTarget(null);
      renderer.shadowMap.autoUpdate = auto;
      renderer.setClearAlpha(alpha);
      scene.background = was;
      for (const o of hidden) o.visible = true;
    },
  };
  return floor;
}
