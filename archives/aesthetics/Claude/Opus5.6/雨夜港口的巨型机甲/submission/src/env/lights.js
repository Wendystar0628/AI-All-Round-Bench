// 灯光表：直升机探照灯（带阴影）、港口逆光、炉光、机身近距灯；以及雾里的光束与光晕
import * as THREE from 'three';
import { U } from '../render/core.js';
import { NL } from '../render/glsl.js';
import { heli, pulse } from './world.js';

const v3 = a => new THREE.Vector3(...a);
/** 光束（体积光）：apex, dir, cosOuter, 颜色, 长度, 阴影序号 */
export const BEAMS = 9;
export function createLights(mech) {
  const L = [], beams = [], glows = [];
  const lampsBy = (type, name) => mech.lamps.filter(l => l.type === type && (!name || l.name === name));
  const near = lampsBy('near'), bar = lampsBy('bar'), up = lampsBy('beam');
  // 机身定向光束：额部与双肩
  const upB = up.map(l => ({ p: v3(l.p), d: v3(l.dir).normalize(), c: new THREE.Color(.86, .95, 1.), k: l.name === 'brow' ? 1 : .85 }));
  const set = (i, p, d, co, ci, col, k, range = 0, src = .5, spill = 0) => { U.uLP.value[i].set(p.x, p.y, p.z, range); U.uLD.value[i].set(d ? d.x : 0, d ? d.y : -1, d ? d.z : 0, d ? co : -2); U.uLC.value[i].set(col[0] * k, col[1] * k, col[2] * k, ci); U.uLS.value[i].set(0, src, spill, 0); };
  const tmp = new THREE.Vector3();
  const cams = [0, 1, 2].map(() => new THREE.PerspectiveCamera(40, 1, 12, 260)), center = new THREE.Vector3(1, 24, 0);
  const H = [{ k: 9.5, c: [.80, .915, 1.], a: 16.5, sp: .26 }, { k: 11, c: [.72, .885, 1.], a: 14, sp: .10 }, { k: 9, c: [.78, .905, 1.], a: 14, sp: .08 }];
  return {
    beams, glows, cams, upB,
    update(t, flashS) {
      const P = pulse(t); U.uPulse.value = P; beams.length = 0; glows.length = 0;
      for (let i = 0; i < 3; i++) {
        const h = heli(i, t), cy = Math.cos(h.yaw), sy = Math.sin(h.yaw), off = [1.5, -2.6, 3.2]; const lamp = s => v3([h.pos[0] + cy * off[0] * s + sy * off[2], h.pos[1] + off[1], h.pos[2] - sy * off[0] * s + cy * off[2]]);
        const p = lamp(1), d = v3(h.tgt).sub(p), D = d.length(); d.normalize(); const co = Math.cos(H[i].a * Math.PI / 180), ci = Math.cos(H[i].a * .55 * Math.PI / 180);
        set(i, p, d, co, ci, H[i].c, H[i].k * D * D, 0, 1, H[i].sp);
        beams.push({ p, d: d.clone(), co: Math.cos(H[i].a * .82 * Math.PI / 180), c: H[i].c, k: [2.0, 6.4, 5.8][i], len: D + 26, sh: i, st: 2.2, l0: 15, pw: 1.45 });
        const p2 = lamp(-1), aim = v3([h.tgt[0] * .3 + h.pos[0] * .62 + 9 * Math.sin(t * .15 + i * 2), 0, h.tgt[2] * .4 + h.pos[2] * .55 + 8 * Math.cos(t * .12 + i)]), d2 = aim.sub(p2).normalize();
        beams.push({ p: p2, d: d2, co: Math.cos(7.5 * Math.PI / 180), c: H[i].c, k: [1.8, 4.4, 4.4][i], len: 95, sh: -1, st: 3.2, l0: 12, pw: 1.5 });
        glows.push({ p, c: H[i].c, k: 20 }, { p: p2, c: H[i].c, k: 13 });
        const cam = cams[i]; cam.position.copy(p); cam.up.set(0, 1, 0); cam.lookAt(center); cam.fov = 2 * Math.asin(Math.min(.95, 43 / p.distanceTo(center))) * 180 / Math.PI; cam.near = Math.max(8, p.distanceTo(center) - 48); cam.far = p.distanceTo(center) + 60; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); U.uSM.value[i].multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      }
      // 港口逆光：岸桥泛光灯（冷白）与堆场高杆灯（钠橙）
      set(3, v3([-50, 47, -44]), v3([48, -30, 44]).normalize(), .30, .85, [1., .93, .80], 4.6 * 70 * 70);
      set(4, v3([62, 50, -52]), v3([-60, -28, 52]).normalize(), .25, .85, [.92, .96, 1.], 4.2 * 82 * 82);
      set(5, v3([-10, 40, -150]), null, 0, 0, [1., .50, .17], 1.75 * 150 * 150);
      // 炉光：从炉口向前散开
      tmp.copy(mech.core).addScaledVector(mech.fwd, 2.6); set(6, tmp.clone(), mech.fwd, -.55, .75, [1., .335, .062], 66 * P, 60, .9); tmp.addScaledVector(mech.fwd, 1.2);
      near.filter(l => l.size > .5).slice(0, 4).forEach((l, k) => { const d = v3(l.dir); set(7 + k, v3(l.p).addScaledVector(d, .5), d, -.25, .8, [1., .95, .78], 15, 17, 1.3); });
      bar.slice(0, 2).forEach((l, k) => { const d = v3(l.dir); set(11 + k, v3(l.p).addScaledVector(d, .6), d, -.2, .8, [.86, .94, 1.], 11, 13, 1.0); });
      set(13, v3([-90, 70, 150]), null, 0, 0, [.40, .62, 1.], .30 * 170 * 170); // 云层与海面回来的冷色补光
      for (const b of upB) { beams.push({ p: b.p, d: b.d, co: Math.cos(5.2 * Math.PI / 180), c: [.86, .95, 1.], k: 6.4 * b.k, len: 84, sh: -1, st: 4.6, l0: 13, pw: 1.62, soft: .30 }); glows.push({ p: b.p.clone().addScaledVector(b.d, .4), c: [.95, .97, .92], k: 3.7, soft: .36 }); }
      glows.push({ p: mech.core.clone().addScaledVector(mech.fwd, 1.0), c: [1., .33, .06], k: 9.5 * P });
      near.forEach(l => glows.push({ p: v3(l.p).addScaledVector(v3(l.dir), .5), c: [1., .95, .80], k: l.size > .5 ? 2.2 : .75, soft: .5 })); bar.forEach(l => glows.push({ p: v3(l.p).addScaledVector(v3(l.dir), .4), c: [.88, .95, 1.], k: 1.1, soft: .5 }));
      mech.lamps.filter(l => l.type === 'nav').forEach(l => { const c = new THREE.Color(l.color); glows.push({ p: v3(l.p), c: [c.r, c.g, c.b], k: .42, r: .18, fall: 1.6 }); });
    },
  };
}
export { NL };
