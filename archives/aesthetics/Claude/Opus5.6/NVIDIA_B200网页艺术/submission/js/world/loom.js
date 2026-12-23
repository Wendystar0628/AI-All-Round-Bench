// 丝：推近一枚单元的金面，原来是织物。经线（金）与纬线（青绿）按三张小图相乘出的组织图起落，这本来就是矩阵乘。
// 织完，一百二十八根纬线从布边拉出去：线的粗细写着输入的一句话，穿过七层交叠，写出输出。
import * as THREE from '../../vendor/three.module.js';
import { threadGeometry, threadMaterial } from '../core/threads.js';
import { glyphMask } from './seam.js';
import { PL, UNIT0 } from './crowd.js';

export const LS = .0019;                       // 织机一格 = 0.0019 mm
export const NW = 64, NF = 128, DX = PL.w / LS / NW, DZ = PL.h / LS / NF;
export const LOOM_Y = PL.y + .0315;
export const X = { cloth: 33.2, in0: 74, in1: 296, lay0: 312, out0: 604, out1: 604 + 227.6 }; // 纬线行进方向上的几段
export const toW = (x, y, z) => [UNIT0.x + x * LS, LOOM_Y + y * LS, UNIT0.z + z * LS];

/** 组织图 = 踏图 × 纹板 × 穿综。纹板 16×16 是一颗 B200 的平面：环、两颗晶粒、八组显存 */
export function draft() {
  const U = Array.from({ length: 16 }, (_, r) => Array.from({ length: 16 }, (_, c) => {
    if (r === 0 || c === 0 || r === 15 || c === 15) return 1; if (r === 1 || c === 1 || r === 14 || c === 14) return 0;
    if (r >= 6 && r <= 9) return c === 7 || c === 8 ? (c === 7 ? 1 : 0) : 1; if (r === 5 || r === 10) return 0; const k = (c - 2) % 3; return c < 14 && k < 2 ? 1 : 0;
  }));
  const H = Array.from({ length: 16 }, (_, s) => Array.from({ length: NW }, (_, i) => +(i % 16 === s))), Tr = Array.from({ length: NF }, (_, j) => Array.from({ length: 16 }, (_, t) => +(j % 16 === t)));
  const M = new Uint8Array(NW * NF); for (let j = 0; j < NF; j++) for (let i = 0; i < NW; i++) { let v = 0; for (let t = 0; t < 16; t++) if (Tr[j][t]) for (let s = 0; s < 16; s++) v |= Tr[j][t] & U[t][s] & H[s][i]; const satin = (i * 3 + j) % 7 === 0; M[j * NW + i] = (satin ? 1 - v : v) * 255; } // 每七根压一次点，布才结实
  return M;
}

const COMMON_V = /* glsl */`
uniform sampler2D uM; uniform float uFell, uShed, uExt; uniform vec4 uPl[4];
float m_(float i, float j){ return (j<0.||j>${NF - 1}.||i<0.||i>${NW - 1}.) ? .5 : texelFetch(uM, ivec2(int(i+.5), int(j+.5)), 0).r; }
float pluck(vec3 p){ float y = 0.; for (int k=0;k<4;k++){ vec4 q = uPl[k]; float dz = (p.z-q.y)/2.6, dx = abs(p.x-q.x)/46.; y += q.z*exp(-dz*dz)*exp(-dx*dx*2.); } return y; }
`;

export class Loom extends THREE.Group {
  constructor() {
    super(); this.position.set(UNIT0.x, LOOM_Y, UNIT0.z); this.scale.setScalar(LS); this.updateMatrixWorld(true); let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const M = draft(), mt = new THREE.DataTexture(M, NW, NF, THREE.RedFormat); mt.unpackAlignment = 1; mt.needsUpdate = true;
    this.uni = { uM: { value: mt }, uFell: { value: -64 }, uShed: { value: 1 }, uExt: { value: 0 }, uPl: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uCl: { value: 1 }, uFront: { value: 0 }, uInk: { value: 0 }, uMin: { value: glyphMask(['二', '何', '以', '为', '一'], 2048, 512, i => [54 + i * 396, 78, 356]) }, uPic: { value: null }, uPicVP: { value: new THREE.Matrix4() }, uOut: { value: 0 }, uThick: { value: 0 } };
    // —— 织机 ——
    const L = []; const sub = 3;
    for (let i = 0; i < NW; i++) { const x = (i - (NW - 1) / 2) * DX, p = [[x, 0, -210], [x, 0, -120]]; for (let k = 0; k <= NF * sub; k++) p.push([x, 0, (k / sub - NF / 2) * DZ]); for (let k = 1; k <= 36; k++) p.push([x, 0, NF / 2 * DZ + k * 4]); L.push({ pts: p, id: rnd(), a: [i, 0, rnd(), 0] }); }
    for (let j = 0; j < NF; j++) { const z = (j - (NF - 1) / 2) * DZ, p = [[-150, 0, z], [-80, 0, z]]; for (let k = 0; k <= NW * sub; k++) p.push([(k / sub - NW / 2) * DX, 0, z]); L.push({ pts: p, id: rnd(), a: [j, 1, rnd(), 0] }); }
    const warp = /* glsl */`
      if (a.y < .5) { // 经
        float jz = p.z/${DZ.toFixed(5)} + ${(NF / 2 - .5).toFixed(1)}; float j0 = floor(jz), f = jz-j0; f = f*f*(3.-2.*f); float w0 = mix(m_(a.x, j0), m_(a.x, j0+1.), f)*2.-1.;
        float d = jz - uFell; float row = floor(uFell+.5), fr = uFell+.5-row; float sg = mix(m_(a.x, row), m_(a.x, row+1.), smoothstep(.62,1.,fr))*2.-1.; if (row < 0. || row > ${NF - 1}.) sg = mod(a.x,2.)*2.-1.;
        float shed = sg*min(d*.36, max(0., 13.-(d-30.)*.22)); float k = smoothstep(-.2,2.2,d); p.y = mix(w0*.36, shed*uShed + w0*.1, k); if (abs(p.z) > 64.3) p.y = (d>0.) ? shed*uShed : 0.;
      } else { float ix = p.x/${DX.toFixed(5)} + ${(NW / 2 - .5).toFixed(1)}; float i0 = floor(ix), f = ix-i0; f = f*f*(3.-2.*f); float w0 = mix(m_(i0, a.x), m_(i0+1., a.x), f)*2.-1.; p.y = -w0*.36; if (abs(p.x) > 33.2) p.y = 0.; }
      p.y += pluck(p)*.35;`;
    const mat = threadMaterial({ a2c: true, width: .84, minPx: 1.0, emisDay: .06, emisNight: .2, uniforms: this.uni, head: COMMON_V, warp, headF: 'uniform float uFell, uCl, uExt; uniform vec2 uHead;', night: 'n = 0.;', mod: /* glsl */`
      { vec3 lp = vec3((vW.x-${UNIT0.x.toFixed(6)})/${LS}, 0., (vW.z-${UNIT0.z.toFixed(6)})/${LS}); float row = floor(uFell+.5), fr = uFell+.5-row;
        if (vA.y < .5) { al *= step(abs(lp.z), 64.2 + uExt*140.); float jz = lp.z/${DZ.toFixed(5)}+63.5; float hx = (mod(row,2.)<.5 ? -1. : 1.)*(smoothstep(0.,.55,fr)*2.-1.)*33.; float near = exp(-pow((jz-uFell)/1.1,2.)); float hit = exp(-abs(lp.x-hx)*.20)*step(0., (mod(row,2.)<.5?1.:-1.)*(hx-lp.x)); extra = near*hit; pul = 0.; col = mix(vec3(1.,.70,.26), vec3(1.,.80,.44), vA.z*.6); }
        else { float j = vA.x; float vis = step(j, row-.5); float dir = mod(j,2.)<.5?1.:-1.; float hx = dir*(smoothstep(0.,.55,fr)*2.-1.)*33.; if (abs(j-row)<.5) vis = step(dir*lp.x, dir*hx); if (uFell > ${NF - 1}.4) vis = 1.; al *= vis*step(abs(lp.x), 33.1 + uExt*110.); float b = mod(floor(j/16.),2.); col = mix(vec3(.030,.150,.62), vec3(.045,.40,.24), b); col = mix(col, vec3(.86,.80,.62), step(.93, vA.z)); extra = abs(j-row)<.5 ? exp(-abs(lp.x-hx)*.35)*3.+.35 : 0.; pul = 0.; }
        if (al < .02) discard; }`, last: 'c += vec3(1.,.88,.60)*extra*4.2; if (vA.y > .5) c = mix(c, c*.4 + col*.95, .55);' });
    const lm = new THREE.Mesh(threadGeometry(L), mat); lm.frustumCulled = false; this.add(lm); this.cloth = lm;
    // —— 推理：128 根丝 + 七层交叠 ——
    const I = []; const spans = [64, 32, 16, 8, 4, 2, 1], lens = [66, 50, 38, 30, 24, 18, 14]; const zi = j => (j - (NF - 1) / 2) * DZ; const brk = [];
    { let x = X.lay0; spans.forEach((d, k) => { brk.push([x, x + lens[k], d]); x += lens[k] + 7; }); } this.brk = brk;
    for (let j = 0; j < NF; j++) { const p = []; for (let x = X.cloth; x <= X.out1 + 70; x += 3.2) p.push([x, 0, zi(j)]); I.push({ pts: p, id: rnd(), a: [j, 0, rnd(), 0] }); }
    brk.forEach(([x0, x1, d], k) => { for (let j = 0; j < NF; j++) { const j2 = j ^ d, up = j2 > j ? 1 : -1, p = []; const n = 18; for (let q = 0; q <= n; q++) { const t = q / n, e = t * t * (3 - 2 * t); p.push([x0 + (x1 - x0) * t, up * Math.sin(Math.PI * t) * (1.2 + d * .34), zi(j) + (zi(j2) - zi(j)) * e]); } I.push({ pts: p, id: rnd(), a: [j, k + 1, rnd(), x0] }); } });
    const im = threadMaterial({ width: .92, minPx: 1.0, pulse: 1, gap: 90, speed: 60, tail: 9, lum: 3.0, emisDay: .2, emisNight: .42, uniforms: this.uni, head: COMMON_V, warp: 'p.y += pluck(p);', headF: 'uniform sampler2D uMin, uPic; uniform mat4 uPicVP; uniform float uFront, uInk, uOut, uThick; float thin = 0.;', mod: /* glsl */`
      { float lx = (vW.x-${UNIT0.x.toFixed(6)})/${LS}, lz = (vW.z-${UNIT0.z.toFixed(6)})/${LS}; float w = vA.y > .5 ? .26 : .20; float m = 0.;
        if (vA.y < .5) { vec2 q = vec2((lx-${X.in0}.)/${X.in1 - X.in0}., .5 - lz/${((X.in1 - X.in0) / 4).toFixed(2)}); if (q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.) m = smoothstep(.3,.7,textureLod(uMin, q, 1.).r)*uInk; w = mix(w, .94, m);
          if (lx > ${X.out0 - 20}.) { vec4 k = uPicVP*vec4(vW,1.); vec2 u = k.xy/k.w*.5+.5; if (k.w>0.&&u.x>-.02&&u.x<1.02&&u.y>-.02&&u.y<1.02) { float g = textureLod(uPic, clamp(u,.001,.999), 0.).r; m = g*uOut; w = mix(w, .94, m); } } }
        float fr = uFront - lx; cut = smoothstep(0., 2., fr); float nose = exp(-max(fr,0.)*.10)*step(0.,fr); 
        float layr = vA.y > .5 ? sin(3.14159*len/tot) : 1.; al = sat((w-abs(x))/max(ex,1e-4)+.5)*vAl*uAlpha*cut; if (vA.y > .5) al *= .30+.55*layr; extra = nose; pul *= (1.-.6*m)*step(.35, fract(rnd*7.7)); thin = (1.-m); col = mix(col, vec3(1.,.82,.48), m); }`, last: 'c = mix(c, vec3(.060,.135,.40)*(vA.y>.5?1.9:1.25) + uPulseCol*pul*uLum*.8, thin*(vA.y>.5?.12:.86)); c += vec3(1.,.86,.55)*extra*1.6;' });
    const inf = new THREE.Mesh(threadGeometry(I), im); inf.frustumCulled = false; inf.renderOrder = 5; this.add(inf); this.inf = inf;
  }
}
