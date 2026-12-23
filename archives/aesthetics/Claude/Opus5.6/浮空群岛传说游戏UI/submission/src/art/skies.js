// 一天的航程：拂晓 → 清晨 → 上午 → 正午 → 火山岛的黄昏 → 凯旋的金色日落
import { vec, lerp } from '../core/util.js';
const S = (o) => ({
  uTop: vec(o.top), uMid: vec(o.mid), uHor: vec(o.hor), uGlow: vec(o.glow), uLit: vec(o.lit), uShd: vec(o.shd), uRim: vec(o.rim), uUnd: vec(o.und),
  uSun: o.sun, uK: o.k, uM: o.m, uCam: o.cam || [0, 0, 1, 1],
});
export const SKIES = {
  dawn: S({ top: '#1d34a6', mid: '#4f86f0', hor: '#ffbfb2', glow: '#ffd08a', lit: '#fffaf5', shd: '#86a2f0', rim: '#ffe9c4', und: '#ff9a9c', sun: [.5, .37, 0, .95], k: [1.06, .75, .16, .8], m: [0, .40, 1, .62] }),
  morning: S({ top: '#1457d8', mid: '#4a9bff', hor: '#cfeaff', glow: '#fff3cf', lit: '#ffffff', shd: '#7fb1f2', rim: '#fff8dc', und: '#ffc7b5', sun: [.82, .78, 0, .7], k: [1, .3, .06, 0], m: [-.05, .36, 3.2, .55] }),
  forenoon: S({ top: '#1f6fe4', mid: '#63b4ff', hor: '#e4f5ff', glow: '#fff6da', lit: '#ffffff', shd: '#93c1f5', rim: '#ffffff', und: '#ffd9c4', sun: [.16, 1.0, 0, .6], k: [1, .2, .05, 0], m: [-.12, .40, 1.2, .6] }),
  noon: S({ top: '#0c45c4', mid: '#2f8dfb', hor: '#bfe6ff', glow: '#dff2ff', lit: '#ffffff', shd: '#6ea6f0', rim: '#ffffff', und: '#bcd8ff', sun: [.62, 1.08, 0, .6], k: [1, .2, .05, 0], m: [-.16, .30, 1.4, .5] }),
  volcano: S({ top: '#1a0f33', mid: '#4d1c3f', hor: '#d8502c', glow: '#ff9a3c', lit: '#8a4550', shd: '#23122f', rim: '#ff9a4d', und: '#e2491c', sun: [.5, .20, 0, .75], k: [.75, .55, .62, 0], m: [-.05, .30, 2.0, .42] }),
  // 战斗中的三种天色：连携时刻（清凉、缓慢）、超载（灼烧）、裂云之后（放晴）
  calm: S({ top: '#0a1c52', mid: '#1f5a92', hor: '#ffb98a', glow: '#ffe6b0', lit: '#a9bfe6', shd: '#1d2a5e', rim: '#d0fff0', und: '#41c9a4', sun: [.5, .20, 0, .75], k: [.85, .6, .45, .5], m: [-.05, .30, 2.0, .42] }),
  inferno: S({ top: '#26040f', mid: '#7d1420', hor: '#ff7a2c', glow: '#ffc14a', lit: '#b8483c', shd: '#2c0a1c', rim: '#ffc06a', und: '#ff5a1c', sun: [.5, .20, 0, 1.1], k: [.85, .8, 1.0, 0], m: [-.02, .30, 2.0, .46] }),
  clear: S({ top: '#0d4ccc', mid: '#3a98ff', hor: '#d6f1ff', glow: '#fff4cf', lit: '#ffffff', shd: '#7eb2f4', rim: '#ffffff', und: '#ffe0c0', sun: [.5, .70, 0, .75], k: [1.05, .4, .06, 0], m: [-.10, .30, 2.0, .5] }),
  sunset: S({ top: '#2f45b4', mid: '#8a90f2', hor: '#ffcf8f', glow: '#ffe2a0', lit: '#fff3da', shd: '#8a86dc', rim: '#fff2bd', und: '#ff9f7a', sun: [.24, .46, .05, 1], k: [1, .9, .2, .15], m: [-.02, .42, 1, .6] }),
};
export function mixSky(a, b, t) {
  if (t <= 0) return a; if (t >= 1) return b; const o = {};
  for (const k in a) o[k] = a[k].map((v, i) => lerp(v, b[k][i], t)); return o;
}
