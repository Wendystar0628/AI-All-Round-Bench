// 光照预计算：太阳方向的静态大阴影图，以及“天光可见度”体积（按方向渲染深度图，累积成一阶球谐辐照度）。
import * as THREE from 'three';
import { Pass, layered } from './pass.js';
import { SKY, GLOBALS } from './glsl.js';
import { SUN } from '../geo/layout.js';

const BIAS = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
export function orthoCam(dir, c, hw, hh, back, front) {
  const cam = new THREE.OrthographicCamera(-hw, hw, hh, -hh, 0, back + front), d = new THREE.Vector3(...dir).normalize();
  cam.up.set(0, 1, 0); if (Math.abs(d.y) > .98) cam.up.set(0, 0, 1); cam.position.set(...c).addScaledVector(d, back); cam.lookAt(...c); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  cam.userData.M = new THREE.Matrix4().multiplyMatrices(BIAS, new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); return cam;
}
export function shadowTarget(w, h, bits = 16) {
  const t = new THREE.WebGLRenderTarget(w, h, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  const d = new THREE.DepthTexture(w, h, bits === 16 ? THREE.UnsignedShortType : THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.LinearFilter; d.compareFunction = THREE.LessEqualCompare; t.depthTexture = d; return t;
}
/** 体积：世界轴对齐，min/size 单位米 */
export const VOL = {
  main: { min: [-216, -16, -216], size: [432, 168, 432], res: [216, 84, 216], hw: 312, hh: 260, c: [0, 60, 0] },
  world: { min: [-640, -264, -640], size: [1280, 400, 1280], res: [256, 80, 256], hw: 920, hh: 780, c: [0, -60, 0] }
};
const ND = 80, BATCH = 16, DR = 1024;

export class Baker {
  constructor(r, sg, G) { this.r = r; this.sg = sg; this.G = G; }
  /** 只渲染满足条件的网格的深度 */
  depth(cam, target, layer, filter) {
    const { r, sg } = this; sg.setMode(true); for (const m of sg.meshes) { m.userData.v = m.visible; m.visible = filter(m); }
    r.setRenderTarget(target, layer); r.setClearColor(0xffffff, 1); r.clear(true, true, false); r.render(sg.scene, cam); r.setClearColor(0, 0);
    for (const m of sg.meshes) m.visible = m.userData.v; sg.setMode(false);
  }
  shadows() {
    const st = m => !m.userData.dynamic && !m.userData.noShadow, G = this.G;
    this.main = shadowTarget(8192, 8192); this.world = shadowTarget(8192, 8192);
    const a = orthoCam(SUN, [0, -8, 0], 216, 336, 700, 500), b = orthoCam(SUN, [0, -70, 0], 636, 520, 1000, 1000);
    this.depth(a, this.main, 0, st); this.depth(b, this.world, 0, st);
    G.sMain.value = this.main.depthTexture; G.sWorld.value = this.world.depthTexture; G.mMain.value.copy(a.userData.M); G.mWorld.value.copy(b.userData.M);
  }
  async volume(key, yieldFn) {
    const V = VOL[key], { r, G } = this, dirs = [], [W, H, D] = V.res;
    for (let i = 0; i < ND; i++) { const y = 1 - 2 * (i + .5) / ND, s = Math.sqrt(1 - y * y), a = i * 2.39996323; dirs.push([Math.cos(a) * s, y, Math.sin(a) * s]); }
    // 方向打散，让每批都覆盖全球
    const ord = dirs.map((d, i) => dirs[(i * 37) % ND]);
    const da = layered('array', DR, DR, BATCH, { type: THREE.FloatType, format: THREE.RedFormat, min: THREE.NearestFilter, mag: THREE.NearestFilter, depth: true });
    const mk = () => layered('3d', W, H, D, { count: 3, type: THREE.HalfFloatType }); let A = mk(), B = mk();
    const u = { uD: { value: da.texture }, uM: { value: Array.from({ length: BATCH }, () => new THREE.Matrix4()) }, uDir: { value: Array.from({ length: BATCH }, () => new THREE.Vector3()) }, uMin: { value: new THREE.Vector3(...V.min) }, uSize: { value: new THREE.Vector3(...V.size) }, uZ: { value: 0 }, uSun: G.uSun };
    const acc = new Pass(`in vec2 vUV; layout(location=0) out vec4 r; layout(location=1) out vec4 g; layout(location=2) out vec4 b; uniform vec3 uSun; uniform sampler2DArray uD; uniform mat4 uM[${BATCH}]; uniform vec3 uDir[${BATCH}]; uniform vec3 uMin,uSize; uniform float uZ; ${SKY}
      void main(){ vec3 p=uMin+uSize*vec3(vUV,uZ); r=g=b=vec4(0.); for(int i=0;i<${BATCH};i++){ vec3 s=(uM[i]*vec4(p,1.)).xyz; float z=textureLod(uD,vec3(s.xy,float(i)),0.).r; float v=(any(lessThan(s.xy,vec2(0.)))||any(greaterThan(s.xy,vec2(1.)))||s.z-z<.00035)?1.:0.;
        vec3 d=uDir[i],L=envCol(d); L=mix(vec3(.105,.090,.080),L,v); r+=L.r*vec4(1.,d); g+=L.g*vec4(1.,d); b+=L.b*vec4(1.,d); } r/=${ND}.; g/=${ND}.; b/=${ND}.; }`, u, { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, name: 'giAcc' });
    const uf = { t0: { value: null }, t1: { value: null }, t2: { value: null }, uZ: { value: 0 } };
    const fill = new Pass(`in vec2 vUV; layout(location=0) out vec4 r; layout(location=1) out vec4 g; layout(location=2) out vec4 b; uniform sampler3D t0,t1,t2; uniform float uZ; const vec3 R=vec3(${W}.,${H}.,${D}.);
      bool bad(vec4 a){ return a.x<.119; }
      void main(){ vec3 p=vec3(vUV,uZ); r=textureLod(t0,p,0.); g=textureLod(t1,p,0.); b=textureLod(t2,p,0.); if(bad(r)){ vec4 a=vec4(0.),c=a,d=a; float n=0.; for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec3 q=p+vec3(x,y,z)/R; vec4 e=textureLod(t0,q,0.); if(!bad(e)){ a+=e; c+=textureLod(t1,q,0.); d+=textureLod(t2,q,0.); n+=1.; } } if(n>0.){ r=a/n; g=c/n; b=d/n; } } }`, uf, { name: 'giFill' });
    for (let z = 0; z < D; z++) { r.setRenderTarget(A, z); r.setClearColor(0, 0); r.clear(true, false, false); }
    const st = m => !m.userData.dynamic && !m.userData.noShadow && !(m.userData.fine && key === 'world');
    for (let k = 0; k < ND; k += BATCH) {
      for (let i = 0; i < BATCH; i++) { const d = ord[k + i], c = orthoCam(d, V.c, V.hw, V.hh, 1100, 1100); this.depth(c, da, i, st); u.uM.value[i].copy(c.userData.M); u.uDir.value[i].set(...d); }
      for (let z = 0; z < D; z++) { u.uZ.value = (z + .5) / D; acc.render(r, A, z); }
      if (yieldFn) await yieldFn();
    }
    for (let it = 0; it < 3; it++) { uf.t0.value = A.textures[0]; uf.t1.value = A.textures[1]; uf.t2.value = A.textures[2]; for (let z = 0; z < D; z++) { uf.uZ.value = (z + .5) / D; fill.render(r, B, z); } const t = A; A = B; B = t; }
    r.setRenderTarget(null); B.dispose(); da.dispose(); acc.mat.dispose(); fill.mat.dispose(); return A;
  }
}
