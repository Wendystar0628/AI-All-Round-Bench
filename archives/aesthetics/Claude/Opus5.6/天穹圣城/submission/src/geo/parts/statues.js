// 立像原型（近、远两档精度）
import { Geo, L } from '../builder.js';
import { figure, FIGS, emitSDF, FBOX } from '../statue.js';
export function statueProtos(a, b) {
  const out = []; for (let i = a; i < b; i++) for (const lo of [0, 1]) { const g = new Geo(); emitSDF(g, figure(FIGS[i]), FBOX, lo ? .062 : .0245, { layer: L.STONE, tint: 1.02, moss: .22 }); const p = g.finish('statue' + i); out.push({ name: 'statue' + i + (lo ? '_lo' : ''), frame: 'proto', far: lo ? 1e9 : 170, near: lo ? 170 : 0, base: p.base, leaf: null, fine: null, water: null, inst: {} }); } return out;
}
