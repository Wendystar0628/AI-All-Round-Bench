// 两个场景共用的影棚：背景、灯光、环境反射、台座与材质语言
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

let envTex = null;
export function getEnv(renderer) {
  if (!envTex) {
    const pm = new THREE.PMREMGenerator(renderer);
    envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
  }
  return envTex;
}

export const PALETTE = {
  bgTop: new THREE.Color('#2a3442'),
  bgBottom: new THREE.Color('#07090d'),
  floor: new THREE.Color('#15181d'),
  accent: '#57c7ff',
};

function noiseTexture(size, base, spread, seed = 1, speck = 0) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < size * size; i++) {
    const n = (rnd() - 0.5) * spread;
    let r = base[0] + n, gg = base[1] + n, b = base[2] + n;
    if (speck && rnd() < speck) { const k = rnd() < 0.5 ? -60 : 70; r += k; gg += k; b += k; }
    img.data[i * 4] = r; img.data[i * 4 + 1] = gg; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // 轻微模糊出石材纹理
  g.filter = 'blur(0.6px)'; g.drawImage(c, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export const textures = {};
export function sharedTextures() {
  if (!textures.slate) {
    textures.slate = noiseTexture(512, [58, 62, 68], 18, 3, 0.01);
    textures.granite = noiseTexture(256, [128, 122, 116], 40, 7, 0.12);
    textures.sand = noiseTexture(512, [178, 160, 128], 34, 11, 0.04);
  }
  return textures;
}

export function buildStage(scene, renderer, opts = {}) {
  const env = getEnv(renderer);
  scene.environment = env;
  scene.environmentIntensity = 0.55;
  // 渐变背景球
  const bg = new THREE.Mesh(
    new THREE.SphereGeometry(40, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: PALETTE.bgTop }, bottom: { value: PALETTE.bgBottom } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 bottom; varying vec3 vP;
        void main(){ float h = normalize(vP).y; vec3 c = mix(bottom, top, smoothstep(-0.05, 0.6, h));
        float v = 0.06 * sin(atan(vP.z, vP.x) * 2.0); c *= 1.0 + v * smoothstep(0.0, 0.5, h);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        }`,
    }),
  );
  bg.renderOrder = -10;
  scene.add(bg);
  // 地面
  const floorY = opts.floorY ?? -0.82;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.MeshStandardMaterial({ color: PALETTE.floor, roughness: 0.9, metalness: 0 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = floorY; floor.receiveShadow = true;
  scene.add(floor);
  scene.fog = new THREE.Fog(PALETTE.bgBottom, 7, 20);
  // 灯光：主光（暖、投影）+ 冷色轮廓光 + 补光 + 天光
  const hemi = new THREE.HemisphereLight(0xc8d8ff, 0x1a1612, 0.45);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff0dc, 2.7);
  key.position.set(1.6, 3.6, 2.1);
  key.castShadow = true;
  const sc = opts.shadowExtent ?? 1.6;
  key.shadow.camera.left = -sc; key.shadow.camera.right = sc; key.shadow.camera.top = sc; key.shadow.camera.bottom = -sc;
  key.shadow.camera.near = 0.5; key.shadow.camera.far = 9;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0003; key.shadow.normalBias = 0.015;
  key.shadow.radius = 3;
  scene.add(key); scene.add(key.target);
  const rim = new THREE.DirectionalLight(0x9cc6ff, 1.5);
  rim.position.set(-2.2, 2.2, -3.0);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffe2c4, 0.45);
  fill.position.set(-2.5, 1.2, 2.0);
  scene.add(fill);
  return { key, rim, fill, hemi, floor, bg, floorY };
}

// 统一的台座：深色石板台面 + 拉丝金属包边
export function buildPedestal(w, d, topY, floorY, opts = {}) {
  const T = sharedTextures();
  const g = new THREE.Group();
  const slate = T.slate.clone(); slate.needsUpdate = true; slate.repeat.set(w * 1.2, d * 1.2);
  const topMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, map: slate, roughness: 0.62, metalness: 0.05 });
  const top = new THREE.Mesh(new RoundedBoxGeometry(w, 0.06, d, 3, 0.012), topMat);
  top.position.y = topY - 0.03; top.receiveShadow = true; top.castShadow = true;
  g.add(top);
  const bodyH = topY - 0.06 - floorY;
  const body = new THREE.Mesh(new RoundedBoxGeometry(w * 0.94, bodyH, d * 0.9, 3, 0.02), new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.8 }));
  body.position.y = floorY + bodyH / 2; body.receiveShadow = true; body.castShadow = true;
  g.add(body);
  const steel = new THREE.MeshStandardMaterial({ color: 0xb8c0c8, metalness: 1, roughness: 0.32 });
  const band = new THREE.Mesh(new RoundedBoxGeometry(w + 0.012, 0.014, d + 0.012, 2, 0.006), steel);
  band.position.y = topY - 0.05; g.add(band);
  if (opts.rim) {
    const rh = opts.rim, t = 0.018;
    const mk = (sx, sz, x, z) => { const m = new THREE.Mesh(new RoundedBoxGeometry(sx, rh, sz, 2, 0.005), steel); m.position.set(x, topY + rh / 2, z); m.castShadow = true; m.receiveShadow = true; g.add(m); };
    mk(w, t, 0, d / 2 - t / 2); mk(w, t, 0, -d / 2 + t / 2); mk(t, d, w / 2 - t / 2, 0); mk(t, d, -w / 2 + t / 2, 0);
  }
  return g;
}

export function makeBallMaterials() {
  const T = sharedTextures();
  return {
    steel: new THREE.MeshStandardMaterial({ color: 0xdfe4ea, metalness: 1.0, roughness: 0.16 }),
    stone: new THREE.MeshStandardMaterial({ color: 0xffffff, map: T.granite, roughness: 0.78, metalness: 0.0 }),
  };
}
