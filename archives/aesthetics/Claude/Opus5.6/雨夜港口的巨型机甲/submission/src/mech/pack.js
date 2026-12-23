// 把 Kit 压成可传输的紧凑数组（y 平移到海平面坐标：脚底 -12，平均海面 0）
export const SEA = 12;
export function pack(K) {
  const sinks = {};
  for (const n of ['main', 'detail', 'over', 'decal', 'glass']) {
    const s = K[n]; if (!s.ni) continue; const pos = s.pos.slice(0, s.nv * 3), nrm = new Int16Array(s.nv * 4);
    for (let i = 0; i < s.nv; i++) { if (K.name !== 'rotor') pos[i * 3 + 1] -= SEA; for (let k = 0; k < 3; k++) nrm[i * 4 + k] = Math.round(Math.max(-1, Math.min(1, s.nrm[i * 3 + k])) * 32767); }
    sinks[n] = { nv: s.nv, ni: s.ni, pos, nrm, att: s.att.slice(0, s.nv * 4), idx: s.idx.slice(0, s.ni), uv: s.uv ? s.uv.slice(0, s.nv * 2) : null };
  }
  const y = p => [p[0], p[1] - SEA, p[2]];
  return { name: K.name, sinks, lamps: K.lamps.map(L => ({ ...L, p: y(L.p) })), drips: K.drips.map(d => ({ ...d, line: d.line.map(y) })), tags: Object.fromEntries(Object.entries(K.tags).map(([k, p]) => [k, y(p)])) };
}
