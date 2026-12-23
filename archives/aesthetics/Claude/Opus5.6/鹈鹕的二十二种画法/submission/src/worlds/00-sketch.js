// 片头、片尾那只朴素的线稿鹈鹕：两个圆、几条直线、一个椭圆，喙有点歪。
import { TAU, PI, mod, ik } from '../core/math.js';
import { spokes, rrect } from '../core/geom.js';
import { path, circle, ellipse, g, tf, d, show } from '../core/svg.js';

export const RW = 74, GEAR = 1.9, PER_REV = TAU * RW * GEAR;
export const INK = '#23262b';
const L = { fill: 'none', stroke: INK, sw: 7, cap: 'round', join: 'round' };

/** 朴素的信封；back 为信封背面（盖邮戳的一面由片尾另画） */
export const sketchLetter = (o = {}) => g({}, path(rrect(-56, -37, 112, 74, 3), { fill: o.fill || '#fff', stroke: o.c || INK, sw: o.sw || 5.5, join: 'round' }), path('M-55 -36L-7 5Q0 10 7 5L55 -36', { fill: 'none', stroke: o.c || INK, sw: o.sw || 5.5, join: 'round', cap: 'round' }), o.stamp === false ? '' : path('M30 -29h17v21h-17Z', { fill: '#e8503a', stroke: o.c || INK, sw: 2.4 }));

/** 线稿车与鹈鹕。原点=两轮中点着地，朝右，高约 400 */
export function sketchRig({ c = INK, fill = '#fff', letter = true, sw = 7 } = {}) {
  const S = { ...L, stroke: c, sw };
  const wheel = (k, x) => g({ tf: `translate(${x} ${-RW})` }, circle(0, 0, RW - sw / 2, { ...S, fill, k: k + 'c' }), g({ k }, path(spokes(0, 0, RW - 10, 6, 0.3, 0), { ...S, sw: sw * 0.36 })), circle(0, 0, 5, { fill: c }));
  const markup = g({ k: 'sk' }, path('M0 0', { ...S, k: 'g2' }), wheel('w1', -104), wheel('w2', 104),
    path('M-104 -74L-10 -70L58 -176L-52 -172L-104 -74M-10 -70L-58 -194M104 -74L54 -204', { ...S, k: 'frm' }), path('M-84 -196H-32M54 -204L24 -214', { ...S, k: 'bar', sw: sw * 1.25 }), circle(-10, -70, 13, { ...S, fill, k: 'cr' }), g({ k: 'pd' }, path('M0 -34V34M-13 -34H13M-13 34H13', { ...S, sw: sw * 0.8 })),
    path('M84 -214H158L148 -160H94Z', { ...S, fill, sw: sw * 0.8, k: 'bs0' }), g({ k: 'let' }, letter ? g({ tf: 'translate(121 -226) rotate(-9) scale(.72)' }, sketchLetter({ c })) : ''), g({ k: 'bsk' }, path('M84 -214H158L148 -160H94Z', { ...S, fill, sw: sw * 0.8 }), path('M108 -214L112 -160M134 -214L130 -160M88 -188H153', { ...S, sw: sw * 0.42 }), path('M60 -190L90 -188', { ...S, sw: sw * 0.7 })),
    g({ k: 'bod' }, path('M-116 -262L-146 -250L-128 -240', { ...S, fill, k: 'tail' }), ellipse(-34, -244, 88, 53, { ...S, fill, k: 'ell' }), path('M22 -276C64 -306 26 -350 40 -384L70 -378C60 -346 92 -300 46 -256', { ...S, fill, k: 'nek' }), circle(58, -394, 31, { ...S, fill, k: 'hed' }), path('M84 -410L206 -372L88 -382', { ...S, fill, k: 'bk1' }), path('M206 -372C176 -334 112 -338 80 -374', { ...S, fill, k: 'bk2' }), circle(66, -402, 5.2, { fill: c, k: 'eye' }), path('M-70 -258C-46 -222 -2 -222 24 -246', { ...S, k: 'wng' }), path('M28 -240L30 -214', { ...S, k: 'arm' })),
    path('M0 0', { ...S, k: 'g1' }), path('M0 0', { ...S, k: 'f1' }), path('M0 0', { ...S, k: 'f2' }));
  return {
    markup,
    pose(r, q, o = {}) {
      const a = q * TAU, dg = a * 180 / PI; tf(r.w1, `rotate(${mod(dg * GEAR, 360)})`); tf(r.w2, `rotate(${mod(dg * GEAR + 20, 360)})`); tf(r.pd, `translate(-10 -70)rotate(${mod(dg, 360)})`);
      for (const [k, ph] of [['1', 0], ['2', PI]]) { let fx = -10 - Math.sin(a + ph) * 34, fy = -70 + Math.cos(a + ph) * 34; const dn = k === '1' ? o.foot || 0 : 0; fx += (8 - fx) * dn; fy += (-4 - fy) * dn; const K = ik(-34, -200, fx, fy, 84, 86, -1); d(r['g' + k], `M-34 -200L${K[0].toFixed(1)} ${K[1].toFixed(1)}L${fx.toFixed(1)} ${fy.toFixed(1)}`); d(r['f' + k], `M${(fx - 6).toFixed(1)} ${fy.toFixed(1)}h26`); }
      tf(r.bod, `translate(0 ${1.6 * Math.cos(a * 2)})rotate(${o.lean || 0} -40 -200)`); if (r.let) show(r.let, !o.noLetter);
    },
  };
}
