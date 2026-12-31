// 驱动板。几何在 board.bin 里，按材质分组，单位毫米，圆心为原点，正面朝 +z
import { STUDIO } from '../../../../stage/light.js';
import { clamp, lerp } from '../draw.js';
import { FETS, FLOWS, PHASE, PORTS, SLIM, WIDE, amps } from './layout.js';

// 实物的材质，参数和影片里的一致
const SKIN = {
  mask: ['#0f6b3a', 0.3, 0, 1], pour: ['#1f8a4c', 0.32, 0, 1], edge: ['#d0c890', 0.6], gold: ['#e8c877', 0.3, 1], via: ['#e8c877', 0.32, 1], silk: ['#eef2ee', 0.7], film: ['#1d1e21', 0.45],
  epoxy: ['#26272a', 0.5], tin: ['#c9ced6', 0.32, 1], laser: ['#b9bec6', 0.7], can: ['#d6dae0', 0.3, 1], ceramic: ['#b08f68', 0.4], ferrite: ['#4a4d52', 0.55], screw: ['#3a3c40', 0.4, 1],
};
export const HEAT = [[0, '#2f6bff'], [0.32, '#86b6ff'], [0.55, '#ffd0a0'], [0.76, '#ff8a4a'], [1, '#e5392f']];

async function load(THREE) {
  const file = await fetch(new URL('./board.bin', import.meta.url)), raw = await new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(raw).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))), group = new THREE.Group();
  let p = 4 + n + ((4 - (n % 4)) % 4);
  for (const [name, count, size] of head) {
    const xyz = new Int16Array(raw, p, count * 3), at = new Float32Array(count * 3), index = new Int32Array(size);
    for (let i = 0, last = [0, 0, 0]; i < xyz.length; i++) at[i] = (last[i % 3] = ((last[i % 3] + xyz[i] + 32768) & 65535) - 32768) / 500;
    p += Math.ceil((count * 6) / 4) * 4;
    const normal = new Int8Array(raw, p, count * 3);
    p += Math.ceil((count * 3) / 4) * 4;
    const step = new Int32Array(raw, p, size);
    for (let i = 0, last = 0; i < size; i++) index[i] = last += step[i];
    p += size * 4;
    const g = new THREE.BufferGeometry(), [color, roughness, metalness = 0, clearcoat = 0] = SKIN[name];
    g.setAttribute('position', new THREE.BufferAttribute(at, 3)).setAttribute('normal', new THREE.BufferAttribute(normal, 3, true)).setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
    const flat = ['silk', 'laser', 'gold'].includes(name), m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ color, roughness, metalness, clearcoat, clearcoatRoughness: 0.2, polygonOffset: flat, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    m.castShadow = !['mask', 'pour', 'silk', 'laser', 'gold'].includes(name);
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

export default async (s, { onPads }) => {
  const { THREE, scene } = s, body = await load(THREE);
  const light = s.studio({ ...STUDIO.metal, env: 0.5, key: { dir: [-0.35, 0.75, 1], color: '#fffaf2', power: 1.9 }, fill: ['#eaf1ff', '#b9c8e6', 0.6] });
  light.reach([0, 0, 0], 46);
  light.key.shadow.radius = 3;
  s.renderer.shadowMap.autoUpdate = false;
  s.renderer.shadowMap.needsUpdate = true;
  scene.add(body);

  /* ---------- 电流：贴着铜皮的带子，里面的短段往前走 ---------- */
  const COPPER = new THREE.Color('#ff9d57'), ribbons = {};
  for (const [k, points] of Object.entries(FLOWS)) {
    const pos = [], side = [], far = [], index = [];
    let d = 0;
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      if (i) d += Math.hypot(p[0] - a[0], p[1] - a[1]);
      for (const e of [-1, 1]) pos.push(p[0], p[1], 0.32), side.push((-(b[1] - a[1]) / l) * e, ((b[0] - a[0]) / l) * e, e), far.push(d);
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    });
    const g = new THREE.BufferGeometry(), i = 'UVW'.indexOf(k);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('side', new THREE.Float32BufferAttribute(side, 3)).setAttribute('far', new THREE.Float32BufferAttribute(far, 1)).setIndex(index);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { a: { value: COPPER }, b: { value: i < 0 ? COPPER : new THREE.Color(PHASE[i]) }, split: { value: i < 0 ? 1e3 : d - 23 }, wide: { value: new THREE.Vector2(1, 1) }, run: { value: new THREE.Vector2() }, reach: { value: 0 } },
      vertexShader: 'attribute vec3 side; attribute float far; uniform vec2 wide; uniform float split; varying float f, e; void main() { f = far; e = side.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(side.xy, 0.) * mix(wide.x, wide.y, step(split, far)) * 1.25, 1.); }',
      fragmentShader: 'uniform vec3 a, b; uniform float split, reach; uniform vec2 run, wide; varying float f, e; void main() { if (f > reach) discard; float k = step(split, f), w = mix(wide.x, wide.y, k); if (w < .04) discard; float q = fract((f - mix(run.x, run.y, k)) / 4.6 - abs(e) * .13), on = smoothstep(.0, .06, q) * (1. - smoothstep(.42, .5, q)); vec3 c = mix(mix(a, b, k), vec3(1., .97, .92), on * (1. - smoothstep(.55, .8, abs(e)))); gl_FragColor = vec4(c, min(1., w * 2.2) * .95); #include <colorspace_fragment>\n }'.replace('#include', '\n#include'),
    }));
    m.length = d;
    m.renderOrder = 2;
    ribbons[k] = m;
    scene.add(m);
  }

  /* ---------- 功率管的温度 ---------- */
  const dot = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), dg = dot.getContext('2d'), fade = dg.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, a] of [[0, 1], [0.35, 0.86], [0.62, 0.42], [0.85, 0.1], [1, 0]]) fade.addColorStop(o, `rgba(255,255,255,${a})`);
  dg.fillStyle = fade;
  dg.fillRect(0, 0, 128, 128);
  const glow = new THREE.CanvasTexture(dot), warm = FETS.map(([x, y, a]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(15, 13.5), new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false, toneMapped: false }));
    m.position.set(x, y, 2.35);
    m.rotation.z = (a * Math.PI) / 180;
    m.renderOrder = 3;
    scene.add(m);
    return m;
  });
  const stops = HEAT.map(([k, c]) => [k, new THREE.Color(c)]), tone = (k, to) => { let i = 0; while (i < stops.length - 2 && k > stops[i + 1][0]) i++; return to.copy(stops[i][1]).lerp(stops[i + 1][1], clamp((k - stops[i][0]) / (stops[i + 1][0] - stops[i][0]))); };

  /* ---------- 焊盘在画面里的位置，接电线用 ---------- */
  const pads = {};
  Object.entries(PORTS).forEach(([k, [x, y]], i, all) => s.point(`pad${k}`, [x, y, 0.4], { paint: (u, v) => ((pads[k] = [u, v]), i === all.length - 1 && onPads(pads)) }));
  s.point('board', [-22, 34, 0.2]);
  s.point('fet', [FETS[1][0], FETS[1][1], 2]);

  s.onSize(() => {
    const L = s.phone ? SLIM : WIDE;
    s.view({ at: [0, 0, 0], yaw: 32, pitch: -20, fov: 16, tall: (L.h / L.board.d) * 82, shift: [L.board.x - L.w / 2, L.board.y - L.h / 2] });
  });
  s.orbit({ yaw: [-50, 66], pitch: [-62, 40] });
  s.parallax(3);

  const state = { heat: 0.6, angle: 0, reach: 0 }, run = [0, 0, 0, 0];
  return {
    state,
    still: () => (state.reach = 0),
    frame(t, dt) {
      const i = amps(state.angle);
      'UVW'.split('').forEach((k, n) => {
        const u = ribbons[k].material.uniforms;
        run[n] += dt * 16 * i[n];
        run[3] += (dt * 16) / 3;
        u.wide.value.set(clamp(i[n]) ** 0.7, Math.abs(i[n]) ** 0.7);
        u.run.value.set(run[n], run[n]);
        u.reach.value = state.reach * ribbons[k].length;
      });
      const back = ribbons.N.material.uniforms;
      back.run.value.set(run[3], run[3]);
      back.reach.value = clamp(state.reach * 2 - 1) * ribbons.N.length;
      warm.forEach((m, n) => {
        const on = Math.abs(i[n >> 1]), h = clamp(state.heat * lerp(0.82, 1.1, on));
        tone(h, m.material.color);
        m.material.opacity = state.reach * lerp(0.3, 0.95, h);
        m.scale.setScalar(lerp(0.75, 1.15, h));
      });
      return !s.calm;
    },
  };
};
