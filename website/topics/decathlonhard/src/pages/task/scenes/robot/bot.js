// 人形机器人的外形：26 个刚性分段，姿势由 body.js 算。另有半透明的残影。数据在 bot.bin
import * as THREE from 'three';
import { com, solve } from './body.js';

const HEAD = { n: 6933, index: 22068, frames: 94 };
const TONES = ['#fbfcff', '#cbd6ea', '#7488ae', '#2c3e69', '#1a2747', '#111a33', '#070d1c', '#16368f', '#2a5fd8', '#14c8cc', '#ff7a2e'];
let solid, hull;

/** 读入外形，顺带返回一段实测的跨墙跳跃 { ms, at, turn } */
export async function loadBot() {
  const bytes = await fetch(new URL('./bot.bin', import.meta.url)).then((r) => r.arrayBuffer());
  const { n, index: m, frames: k } = HEAD;
  let o = 0;
  const take = (T, len) => new T(bytes, o, len, (o += T.BYTES_PER_ELEMENT * len));
  const at = take(Float32Array, k * 3), pos = take(Int16Array, n * 3), index = take(Uint16Array, m), turn = take(Int16Array, k * 104), ms = take(Uint16Array, k);
  const normal = take(Int8Array, n * 3), smooth = take(Int8Array, n * 3), tone = take(Uint8Array, n), part = take(Uint8Array, n);
  if (!solid) {
    const rgb = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), c = new THREE.Color();
    for (let i = 0; i < n; i++) c.set(TONES[tone[i]]).toArray(rgb, i * 3), (si[i * 4] = part[i]), (sw[i * 4] = 1);
    const P = new THREE.BufferAttribute(Float32Array.from(pos, (v) => v / 2e4), 3), A = (a, d, u) => new THREE.BufferAttribute(a, d, u);
    const C = A(rgb, 3), I = A(si, 4), W = A(sw, 4), X = A(index.slice(), 1);
    [solid, hull] = [normal, smooth].map((N) => {
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries({ position: P, normal: A(N, 3, true), color: C, skinIndex: I, skinWeight: W })) g.setAttribute(name, a);
      return g.setIndex(X);
    });
  }
  return { ms, at, turn };
}

const SKIN = ['beginnormal_vertex', 'skinbase_vertex', 'skinnormal_vertex', 'defaultnormal_vertex', 'begin_vertex', 'skinning_vertex', 'project_vertex'].map((x) => `#include <${x}>`).join('\n');
// 沿法线往外推 px 个像素：0 是原样，背面推出去就是轮廓线
const flat = (u, extra) => new THREE.ShaderMaterial({
  uniforms: u, ...extra,
  vertexShader: `#include <common>\n#include <skinning_pars_vertex>\nuniform float px; uniform vec2 res;\nvoid main(){\n${SKIN}\nvec2 n = transformedNormal.xy;\n#ifdef FLIP_SIDED\nn = -n;\n#endif\nn /= max(length(n), 1e-4); gl_Position.xy += n * px * 2. / res * gl_Position.w; }`,
  fragmentShader: 'uniform vec3 color; uniform float alpha;\nvoid main(){ gl_FragColor = vec4(color, alpha);\n#include <colorspace_fragment>\n}',
});

/** 一台机器人，加进 parent。ghost 为真时是半透明的残影。set(姿势) 摆好，com() 是它此刻的重心 */
export function createBot(s, parent, { ghost = false, color = '#5b86d6' } = {}) {
  const group = new THREE.Group(), bones = Array.from({ length: 26 }, () => Object.assign(new THREE.Bone(), { matrixAutoUpdate: false }));
  group.add(...bones);
  parent.add(group);
  const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  const part = (geo, mat, order) => {
    const m = new THREE.SkinnedMesh(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = order;
    m.bind(skeleton, new THREE.Matrix4());
    group.add(m);
    return m;
  };
  const res = new THREE.Vector2(1, 1), line = { px: { value: 1 }, res: { value: res }, color: { value: new THREE.Color(ghost ? color : '#16223a') }, alpha: { value: ghost ? 0 : 1 } };
  const inner = { px: { value: 0 }, res: { value: res }, color: { value: new THREE.Color(color) }, alpha: { value: 0 } };
  if (ghost) {
    part(solid, new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true }), 1);
    part(solid, flat(inner, { transparent: true, depthWrite: false }), 1.2);
    part(hull, flat(line, { transparent: true, side: THREE.BackSide, depthWrite: false }), 1.1);
  } else {
    const body = part(solid, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.08, side: THREE.DoubleSide }), 0);
    body.castShadow = body.receiveShadow = true;
    part(hull, flat(line, { side: THREE.BackSide }), 0);
  }
  s.onSize(() => {
    s.renderer.getDrawingBufferSize(res);
    line.px.value = (ghost ? 1.3 : 1.1) * s.renderer.getPixelRatio();
  });
  const one = new THREE.Vector3(1, 1, 1);
  let frame;
  return {
    group,
    set(p) {
      frame = solve(p);
      for (let i = 0; i < 26; i++) bones[i].matrix.compose(frame.p[i], frame.q[i], one), (bones[i].matrixWorldNeedsUpdate = true);
      return this;
    },
    com: () => com(frame),
    get frame() {
      return frame;
    },
    show(k) {
      group.visible = k > 0.01;
      if (ghost) (line.alpha.value = k * 0.75), (inner.alpha.value = k * 0.16);
    },
  };
}
