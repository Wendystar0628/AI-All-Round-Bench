// 抵颞击穿动作序列：S01→S02→S03→D06→S04→S05→S06→S07→M07→S08 同位硬切。
// 身体在十帧里逐像素对齐；取景一律以太阳穴（枪口贴合处）为锚，推多近都钉死在画面同一点。
import { getArt } from '../core/assets.js';
import { idx } from '../core/time.js';
/** 原图像素（1768×1616）：太阳穴/枪口贴合处、肩后裂心、双眼中点、外伸手指尖 */
export const TEMPLE = [1368, 408], CORE = [918, 612], EYES = [1240, 412], HAND = [384, 1206];
export const SEQ = ['S01', 'S02', 'S03', 'D06', 'S04', 'S05', 'S06', 'S07', 'M07', 'S08'];
/** 用到 D06 / M07 时一并列进镜头 art 的参照帧（借它的干净轮廓去毛边） */
export const REF = 'S03';
// D06、M07 整体略暗、发丝间有灰底残边：校到与其余帧同一明度，并以 S03 的轮廓收边（枪手与碎翼保留自身）
const TONE = { D06: { exp: 1.085, con: 1.05 }, M07: { exp: 1.085, con: 1.05 }, S06: { exp: 1.0, con: .98 }, S07: { exp: .975, con: .98 } };
const OWN = 'float own=S(1344.,1356.,px.x)*S(350.,366.,px.y)*(1.-S(628.,648.,px.y));float rf=mix(S(.08,.55,texture(uRef,uv).a),1.,own);';
const TRIM = { D06: OWN + 'a*=rf;', M07: OWN + 'float xe=px.y<345.?800.+(px.y-190.)*.477:874.+(px.y-345.)*.877;float zn=max(S(990.,1012.,px.x),S(1.,7.,px.x-xe)*(1.-S(470.,500.,px.y)));a*=mix(1.,rf,zn);a*=1.-S(8.,4.,abs((px.x-693.)*.881-(px.y-165.)*.473))*S(158.,166.,px.y)*S(322.,310.,px.y);' };
/** 取景：太阳穴钉在画面 (x,y)、放大 s 倍时，原图像素 → 画面像素 */
export const at = ({ x, y, s }, [px, py]) => [x + (px - TEMPLE[0]) * s, y + (py - TEMPLE[1]) * s];
/** 按切点表取当前帧：cuts=[[时刻,id]...] → {id,i,t0,dt} */
export function frameAt(t, cuts) { const i = Math.max(0, idx(t, cuts.map(c => c[0]))); return { id: cuts[i][1], i, t0: cuts[i][0], dt: t - cuts[i][0] }; }
/**
 * 画序列中的一帧，太阳穴像素锁定在 (x,y)。view={x,y,s}；q 为 g.art 的其余选项（exp/con 在校色基础上再乘）。
 * 需要绕别的点推近时，外面套 g.cam2 即可。
 */
export function temple(g, id, view, q = {}) {
  const T = TONE[id] || {}, ref = TRIM[id] && getArt(REF), trim = ref?.ready;
  return g.art(id, { pin: TEMPLE, x: view.x, y: view.y, s: view.s, ...q, exp: (q.exp ?? 1) * (T.exp ?? 1), con: (q.con ?? 1) * (T.con ?? 1), ...(trim ? { fx: TRIM[id] + (q.fx || ''), u: { uRef: ref.tex, ...(q.u || {}) } } : {}) });
}
