// 机甲总装：各部件建模 → 摆姿态（上身微转向持剑侧、胸口挺出、头平视）→ 输出成组网格
import { Kit } from '../geo/mesh.js';
import { DEG } from '../geo/math.js';
import { chest, RC, RZ } from './torso.js';
import { collar, upperChest, neckGuard } from './collar.js';
import { head } from './head.js';
import { wings, spine, backShell } from './back.js';
import { core, ribs, abdomen } from './waist.js';
import { pelvis } from './pelvis.js';
import { thigh, knee, shin, foot } from './leg.js';
import { shoulder, arm } from './arm.js';
import { bowl, rotor, cover, BLADES } from './reactor.js';
export { makeAtlas } from './decals.js';
export { RC, RZ, BLADES };

export const TWIST = { yaw: 9, pitch: -2, y0: 46.2, y1: 52.5, headYaw: -6 };
const sm = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
/** 上身扭转：腰腹一段渐变，胸以上整体转动。返回对点 / 方向的变换 */
function twist(p, dir, isDir) {
  const k = sm((p[1] - TWIST.y0) / (TWIST.y1 - TWIST.y0)), a = TWIST.yaw * DEG * k, b = TWIST.pitch * DEG * k, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  const q = isDir ? dir : [p[0], p[1] - 50, p[2]], y = q[1] * cb - q[2] * sb, z = q[1] * sb + q[2] * cb, x = q[0];
  return isDir ? [x * ca + z * sa, y, -x * sa + z * ca] : [x * ca + z * sa, y + 50, -x * sa + z * ca];
}
function headTurn(p, dir, isDir) { // 绕颈轴回正，并抵消上身后仰
  const a = TWIST.headYaw * DEG, b = -TWIST.pitch * DEG, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), q = isDir ? dir : [p[0], p[1] - 64.6, p[2] - 0.35];
  const y = q[1] * cb - q[2] * sb, z = q[1] * sb + q[2] * cb, x = q[0], r = [x * ca + z * sa, y, -x * sa + z * ca];
  return isDir ? r : [r[0], r[1] + 64.6, r[2] + 0.35];
}
function deform(K, f) {
  for (const s of [K.main, K.detail, K.over, K.decal, K.glass]) for (let i = 0; i < s.nv; i++) {
    const o = i * 3, p = [s.pos[o], s.pos[o + 1], s.pos[o + 2]], n = f(p, [s.nrm[o], s.nrm[o + 1], s.nrm[o + 2]], true), q = f(p, null, false);
    s.pos[o] = q[0]; s.pos[o + 1] = q[1]; s.pos[o + 2] = q[2]; s.nrm[o] = n[0]; s.nrm[o + 1] = n[1]; s.nrm[o + 2] = n[2];
  }
  for (const L of K.lamps) { if (L.dir) L.dir = f(L.p, L.dir, true); L.p = f(L.p, null, false); }
  for (const D of K.drips) D.line = D.line.map(p => f(p, null, false));
  for (const k in K.tags) K.tags[k] = f(K.tags[k], null, false);
}
/** 炉心的位置与朝向（姿态变换后） */
export function reactorFrame() { const c = [RC[0], RC[1], RZ]; return { c: twist(c, null, false), x: twist(c, [1, 0, 0], true), y: twist(c, [0, 1, 0], true), z: twist(c, [0, 0, 1], true) }; }

export const PARTS = {
  torso: K => { core(K); chest(K); bowl(K); cover(K); ribs(K); abdomen(K); collar(K); upperChest(K); neckGuard(K); wings(K); spine(K); backShell(K); },
  head, pelvis,
  leg: K => K.both(() => { thigh(K); knee(K); }),
  shin: K => K.both(() => { shin(K); foot(K); }),
  shoulder: K => K.both(s => shoulder(K, s)),
  arm: K => K.both(s => arm(K, s)),
  rotor,
};
export function buildPart(name, posed = true) {
  const K = new Kit(name); K.seed = name.split('').reduce((s, c) => s * 31 + c.charCodeAt(0) | 0, 7) & 0xffff; PARTS[name](K);
  if (posed) { if (name === 'head') deform(K, headTurn); if (['torso', 'head', 'shoulder', 'arm'].includes(name)) deform(K, twist); }
  return K;
}
export function buildMech({ only = null, posed = true } = {}) { return Object.keys(PARTS).filter(n => !only || only.includes(n)).map(n => buildPart(n, posed)); }
