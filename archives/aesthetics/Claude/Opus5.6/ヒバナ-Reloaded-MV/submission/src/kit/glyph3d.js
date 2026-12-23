// 立体字：把片名/宣言字的轮廓挤出成带倒角的厚字。单位 = em。
import { THREE } from '../core/gfx.js';
import { glyphData } from '../core/assets.js';
const cache = new Map();
/** 字形几何：格心为原点、1em 见方；depth 厚度(em)，bevel 倒角(em) */
export function glyphGeo(c, { depth = .16, bevel = .012, seg = 6 } = {}) {
  const k = c + depth + ',' + bevel; if (cache.has(k)) return cache.get(k); const D = glyphData(), G = D.g[c]; if (!G) return null; const u = 1 / D.upm, sp = new THREE.ShapePath();
  for (const p of G.p) { const q = p.slice(1).map(v => v * u); if (p[0] === 'M') sp.moveTo(q[0], q[1]); else if (p[0] === 'L') sp.lineTo(q[0], q[1]); else if (p[0] === 'C') sp.bezierCurveTo(...q); else if (p[0] === 'Q') sp.quadraticCurveTo(...q); else if (p[0] === 'Z') sp.currentPath.closePath(); }
  const shapes = sp.toShapes(true), g = new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: seg }); g.translate(-G.w * u / 2, -.38, -depth / 2);
  const ps = g.attributes.position, uv = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < ps.count; i++) Math.abs(n.getZ(i)) > .7 ? uv.setXY(i, ps.getX(i), ps.getY(i)) : uv.setXY(i, ps.getZ(i), Math.abs(n.getX(i)) > Math.abs(n.getY(i)) ? ps.getY(i) : ps.getX(i));
  g.userData = { w: G.w * u }; cache.set(k, g); return g;
}
export const glyphW = c => { const D = glyphData(); return D.g[c] ? D.g[c].w / D.upm : .5; };
