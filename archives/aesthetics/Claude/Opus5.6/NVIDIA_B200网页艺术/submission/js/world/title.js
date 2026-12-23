// 开场标题：严丝 | 合缝。四个字由走线写成，和封装连在同一条线上：自左缘入画，穿过芯片，自右缘出画。
import * as THREE from '../../vendor/three.module.js';
import { glyphLines } from '../core/glyphs.js';
import { threadGeometry, threadMaterial, threadShadowMaterial } from '../core/threads.js';
import { PKG } from './package.js';

export const TITLE = { gw: 36.5, gd: 46.5, z: -22, x: 46.5, gap: 4 };
const EXT = {
  严: { 4: [[-130, 14], [90, 14]] }, 丝: { 3: [[94, 20], [58, 66], [121, 66]], 4: [[3, 90], [121, 90]] },
  合: { 0: [[-21, 53.6], [-4.5, 53.6], [50, 5], [96, 46]] }, 缝: { 12: [[42, 81], [54, 91], [260, 91]] },
};
export function titlePlacement() { const { gw, z, x, gap } = TITLE; return [['严', -x - gw * 2 - gap, z], ['丝', -x - gw, z], ['合', x, z], ['缝', x + gw + gap, z]]; }

export class Title extends THREE.Group {
  constructor() {
    super(); const y = PKG.y0 + .36, lines = []; const { gw, gd } = TITLE;
    for (const [ch, x0, z0] of titlePlacement()) for (const l of glyphLines(ch, { ext: EXT[ch] })) {
      let p = l.pts.map(q => [x0 + q[0] / 100 * gw, y, z0 + q[1] / 100 * gd]); if (Math.abs(p[0][0]) > Math.abs(p[p.length - 1][0])) p.reverse(); // 起点朝向芯片：收丝时向芯片收回
      const near = Math.min(...p.map(q => Math.abs(q[0]))); lines.push({ pts: p, id: (l.stroke * .37 + l.lane * .045) % 1, a: [Math.min(1, Math.max(0, (near - 40) / 100)) * -1 + 1, 0, 0, 0] });
    }
    const g = threadGeometry(lines); this.mat = threadMaterial({ width: .60, minPx: 1.2, pulse: 1, gap: 90, speed: 26, tail: 7, lum: 2.4, emisDay: .05, emisNight: .60, nightColor: [1, .70, .30], spread: 1.0, rev: true });
    this.shadowMat = threadShadowMaterial(this.mat, { alpha: .55, fat: 2.2, offset: [.35, -.1, .25] });
    const a = new THREE.Mesh(g, this.shadowMat), b = new THREE.Mesh(g, this.mat); a.renderOrder = 1; b.renderOrder = 2; a.frustumCulled = b.frustumCulled = false; this.add(a, b);
  }
  set grow(v) { this.mat.uniforms.uGrow.value = v; this.visible = v > .001; }
}
