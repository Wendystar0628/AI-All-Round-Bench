// 船体放样：带折角线、舷弧、首柱的渔船船壳
import * as THREE from 'three';
import { merge, setColor } from '../core/geo.js';
import { smooth, clamp } from '../core/util.js';

export function makeHull(o) {
  const { L, B, D, freeboard, sheer = 0.3, rake = 0.5, bottom = 0x24506a, boot = 0xc9483a, top = 0xf7f5ef, stripe = 0x2f6f9e, vc = 0.42, ns = 20 } = o;
  const xOf = (s) => (s - 0.5) * L;
  const hb = (s) => (B / 2) * (0.80 + 0.20 * smooth(0, 0.36, s)) * (1 - Math.pow(Math.max(0, (s - 0.42) / 0.58), 2.3));
  const sh = (s) => freeboard + sheer * s * s;
  const kd = (s) => -D * (1 - 0.88 * Math.pow(Math.max(0, (s - 0.68) / 0.32), 2.0));
  const g = (v) => (v < vc ? 0.80 * Math.pow(Math.max(v, 0) / vc, 0.72) : 0.80 + 0.20 * Math.pow((v - vc) / (1 - vc), 0.85));
  const vOfY = (s, y) => clamp((y - kd(s)) / (sh(s) - kd(s)), 0, 1);
  const pt = (s, v, side = 1) => {
    const x = xOf(s) - rake * Math.pow(1 - v, 1.6) * smooth(0.72, 1, s);
    return [x, kd(s) + (sh(s) - kd(s)) * v, side * hb(s) * g(v)];
  };
  // 色带分界（按高度）
  const yBoot0 = -0.03, yBoot1 = 0.07, vStripe = 0.86;
  const bands = [
    { v0: () => 0, v1: (s) => Math.min(vc, vOfY(s, yBoot0)), col: bottom },
    { v0: (s) => Math.min(vc, vOfY(s, yBoot0)), v1: (s) => Math.min(vc, vOfY(s, yBoot1)), col: boot },
    { v0: (s) => Math.min(vc, vOfY(s, yBoot1)), v1: () => vc, col: top },
    { v0: () => vc, v1: (s) => Math.max(vc, Math.min(vStripe, vOfY(s, yBoot1))), col: top },
    { v0: (s) => Math.max(vc, Math.min(vStripe, vOfY(s, yBoot1))), v1: () => vStripe, col: top },
    { v0: () => vStripe, v1: () => 1, col: stripe },
  ];
  const parts = [];
  const nrmAcc = new Map();
  const strips = [];
  for (const side of [1, -1]) {
    for (const bd of bands) {
      const nv = 4, pos = [], uv = [], idx = [];
      for (let i = 0; i <= ns; i++) {
        const s = i / ns;
        for (let j = 0; j <= nv; j++) {
          const v = bd.v0(s) + (bd.v1(s) - bd.v0(s)) * (j / nv);
          const p = pt(s, v, side);
          pos.push(p[0], p[1], p[2]); uv.push(s * 2, v * 1.4);
        }
      }
      for (let i = 0; i < ns; i++) for (let j = 0; j < nv; j++) {
        const a = i * (nv + 1) + j, b = a + 1, c = a + nv + 1, d = c + 1;
        if (side > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
      }
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      gg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      gg.setIndex(idx); gg.computeVertexNormals();
      setColor(gg, bd.col);
      strips.push(gg);
    }
  }
  // 同一位置顶点法线取平均（消除色带分界处的明暗接缝，保留折角线）
  for (const gg of strips) {
    const p = gg.attributes.position, n = gg.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const key = `${Math.round(p.getX(i) * 500)}_${Math.round(p.getY(i) * 500)}_${Math.round(p.getZ(i) * 500)}`;
      let a = nrmAcc.get(key);
      if (!a) { a = { x: 0, y: 0, z: 0, ids: [] }; nrmAcc.set(key, a); }
      a.x += n.getX(i); a.y += n.getY(i); a.z += n.getZ(i); a.ids.push([n, i]);
    }
  }
  for (const a of nrmAcc.values()) {
    if (a.ids.length < 2) continue;
    const l = Math.hypot(a.x, a.y, a.z) || 1;
    for (const [n, i] of a.ids) n.setXYZ(i, a.x / l, a.y / l, a.z / l);
  }
  parts.push(...strips);
  // 艉封板
  {
    const pos = [], n = 10;
    const ring = [];
    for (let j = 0; j <= n; j++) ring.push(pt(0, j / n, 1));
    for (let j = n; j >= 0; j--) ring.push(pt(0, j / n, -1));
    const c = pt(0, 0.5, 0); c[2] = 0;
    for (let i = 0; i < ring.length - 1; i++) pos.push(...c, ...ring[i], ...ring[i + 1]);
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    gg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
    gg.computeVertexNormals();
    setColor(gg, top);
    parts.push(gg);
  }
  const geo = merge(parts);
  return {
    geo, L, B, xOf, hb, sh, kd, g, pt, vOfY,
    /** 甲板：y 高度处沿船长方向的半宽 */
    halfAt: (s, y) => hb(s) * g(vOfY(s, y)),
    /** 甲板面 + 内舷墙 + 舷缘压条 */
    deck(deckY, inset = 0.05, capW = 0.07, colDeck = 0xdfe6e2, colInner = 0xeef0ec, colCap = 0x8a5a44) {
      const parts2 = [];
      const quadStrip = (fa, fb, col, flip) => {
        const pos = [], idx = [], uv = [];
        for (let i = 0; i <= ns; i++) { const s = i / ns; const a = fa(s), b = fb(s); pos.push(...a, ...b); uv.push(s, 0, s, 1); }
        for (let i = 0; i < ns; i++) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
        const gg = new THREE.BufferGeometry();
        gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        gg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        gg.setIndex(idx); gg.computeVertexNormals(); setColor(gg, col);
        return gg;
      };
      for (const side of [1, -1]) {
        const fl = side < 0;
        const zIn = (s) => Math.max(0, hb(s) * g(vOfY(s, deckY)) - inset);
        // 甲板（从中线到舷边）
        parts2.push(quadStrip((s) => [xOf(s), deckY, 0], (s) => [xOf(s), deckY, side * zIn(s)], colDeck, !fl));
        // 内舷墙
        parts2.push(quadStrip((s) => [xOf(s), deckY, side * zIn(s)], (s) => { const p = pt(s, 1, side); return [p[0], p[1], p[2] - side * capW]; }, colInner, !fl));
        // 舷缘压条
        parts2.push(quadStrip((s) => { const p = pt(s, 1, side); return [p[0], p[1] + 0.012, p[2]]; }, (s) => { const p = pt(s, 1, side); return [p[0], p[1] + 0.012, p[2] - side * capW]; }, colCap, fl));
      }
      return merge(parts2);
    },
    /** 舷缘线上的点（用于护舷、缆绳、航灯等） */
    sheerPt: (s, side = 1) => pt(s, 1, side),
    /** 贴合船壳的曲面贴片（船名等）：d0,d1 为距舷缘向下的距离 */
    patch(s0, s1, d0, d1, side, n = 6, off = 0.014) {
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= n; i++) {
        const s = s0 + (s1 - s0) * (i / n);
        [[0, d0], [1, d1]].forEach(([k, d]) => {
          const y = sh(s) - d, p = pt(s, vOfY(s, y), side);
          pos.push(p[0], p[1], p[2] + side * off); uv.push(side > 0 ? i / n : 1 - i / n, 1 - k);
        });
      }
      for (let i = 0; i < n; i++) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      return g;
    },
    /** 吃水线处的半宽 */
    waterPt: (s, side = 1, y = 0) => { const p = pt(s, vOfY(s, y), side); return p; },
  };
}
