// 棋盘和棋子。一格是一个单位，棋盘中心在原点，盘面高度为 0。木纹、线和白子的生长纹都在画布上现画
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const SIDE = 20.4, THICK = 3.2, HIGH = 0.5, R = 0.482;
const BEVEL = 0.14;
const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
export const spot = (p) => [(p % 19) - 9, Math.floor(p / 19) - 9];

function paper(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}
// 浅枫木直纹：横向几层噪声决定年轮的明暗，纵向略有起伏
function wood(w, h, scale, seed, light, dark, grain) {
  const [c, g] = paper(w, h), d = g.createImageData(w, h), px = new Uint32Array(d.data.buffer), rnd = seeded(seed), T = Float32Array.from({ length: 4096 }, rnd);
  const noise = (x) => { const i = Math.floor(x), f = x - i, a = T[i & 4095]; return a + (T[(i + 1) & 4095] - a) * f * f * (3 - 2 * f); };
  for (let y = 0; y < h; y++) {
    const v = y / h, warp = (noise(v * 3 + 7) - 0.5) * 0.5 + (noise(v * 9 + 31) - 0.5) * 0.12;
    for (let x = 0; x < w; x++) {
      const u = (x / w) * scale + warp + (noise(v * 2 + (x / w) * 5) - 0.5) * 0.35;
      const k = Math.min(1, noise(u * 5.2) ** 1.9 * grain + noise(u * 23 + 90) * 0.18 + noise(u * 90 + 400) * 0.084 + noise(u * 40 + v * 26) * 0.056);
      px[y * w + x] = (255 << 24) | ((light[2] + (dark[2] - light[2]) * k) << 16) | ((light[1] + (dark[1] - light[1]) * k) << 8) | (light[0] + (dark[0] - light[0]) * k);
    }
  }
  g.putImageData(d, 0, 0);
  return c;
}

export function goban({ THREE, scene, renderer, phone }) {
  const texture = (c) => Object.assign(new THREE.CanvasTexture(c), { colorSpace: THREE.SRGBColorSpace, anisotropy: renderer.capabilities.getMaxAnisotropy() });
  const S = phone ? 1024 : 2048, [lid, g] = paper(S, S), u = S / (SIDE - BEVEL * 2), o = S / 2 - 9 * u;
  g.drawImage(wood(S / 2, S / 2, 20, 71, [236, 192, 128], [198, 138, 74], 0.3), 0, 0, S, S);
  g.strokeStyle = g.fillStyle = '#203469';
  g.lineCap = 'square';
  g.beginPath();
  for (let i = 0; i < 19; i++) g.moveTo(o, o + i * u), g.lineTo(o + 18 * u, o + i * u), g.moveTo(o + i * u, o), g.lineTo(o + i * u, o + 18 * u);
  g.lineWidth = S / 640;
  g.stroke();
  g.lineWidth = S / 340;
  g.strokeRect(o, o, 18 * u, 18 * u);
  for (const a of [3, 9, 15]) for (const b of [3, 9, 15]) g.beginPath(), g.arc(o + a * u, o + b * u, S / 215, 0, 7), g.fill();

  const side = texture(wood(256, 1024, 3.2, 1234, [240, 190, 118], [205, 138, 70], 0.42));
  side.center.set(0.5, 0.5);
  side.rotation = Math.PI / 2;
  const body = new THREE.Mesh(new RoundedBoxGeometry(SIDE, THICK, SIDE, 4, BEVEL), new THREE.MeshStandardMaterial({ map: side, roughness: 0.6 }));
  body.position.y = -THICK / 2 - 0.002;
  body.castShadow = true;
  const top = new THREE.Mesh(new THREE.PlaneGeometry(SIDE - BEVEL * 2, SIDE - BEVEL * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: texture(lid), roughness: 0.55 }));
  top.position.y = 0.001;
  top.receiveShadow = true;
  scene.add(body, top);

  // 棋子：黑子带蓝灰的高光，白子冷白，有极淡的生长纹
  const [sc, sg] = paper(256, 256), rnd = seeded(99);
  sg.fillStyle = '#eaf0fa';
  sg.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 24; i++) (sg.strokeStyle = '#a9bfe8'), (sg.globalAlpha = 0.07 + rnd() * 0.12), (sg.lineWidth = 1 + rnd() * 1.6), sg.beginPath(), sg.arc(128, 505, 232 + i * 11 + rnd() * 4, 0, 7), sg.stroke();
  const shape = new THREE.SphereGeometry(1, 40, 20), at = shape.attributes;
  for (let i = 0; i < at.position.count; i++) at.uv.setXY(i, 0.5 + at.position.getX(i) * 0.48, 0.5 + at.position.getZ(i) * 0.48);
  shape.scale(R, HIGH / 2, R);
  const skin = { b: new THREE.MeshPhysicalMaterial({ color: '#0a1130', roughness: 0.34, specularColor: '#b4c8ff' }), w: new THREE.MeshPhysicalMaterial({ map: texture(sc), roughness: 0.36 }) };
  const many = (count, geometry, material, cast = true) => {
    const m = new THREE.InstancedMesh(geometry, material, count);
    m.count = 0;
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = cast;
    scene.add(m);
    return m;
  };
  return { body, top, shape, skin, many, set: (count, cast) => ({ b: many(count, shape, skin.b, cast), w: many(count, shape, skin.w, cast) }) };
}
