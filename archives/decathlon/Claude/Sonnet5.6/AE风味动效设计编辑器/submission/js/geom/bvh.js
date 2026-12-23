// 三角形 BVH（支持随变形 refit），用于碰撞与点选
export class BVH {
  constructor(mesh) {
    this.idx = mesh.idx;
    this.pos = mesh.pos;
    const nt = this.idx.length / 3;
    const cen = new Float32Array(nt * 3);
    for (let t = 0; t < nt; t++) {
      for (let d = 0; d < 3; d++) cen[t * 3 + d] = (this.pos[this.idx[t * 3] * 3 + d] + this.pos[this.idx[t * 3 + 1] * 3 + d] + this.pos[this.idx[t * 3 + 2] * 3 + d]) / 3;
    }
    const order = new Uint32Array(nt);
    for (let i = 0; i < nt; i++) order[i] = i;
    const nodes = [];
    const build = (s, e) => {
      const node = { s, e, l: -1, r: -1 };
      const id = nodes.length;
      nodes.push(node);
      if (e - s > 6) {
        let min = [1e30, 1e30, 1e30], max = [-1e30, -1e30, -1e30];
        for (let i = s; i < e; i++) for (let d = 0; d < 3; d++) {
          const v = cen[order[i] * 3 + d];
          if (v < min[d]) min[d] = v;
          if (v > max[d]) max[d] = v;
        }
        let axis = 0;
        if (max[1] - min[1] > max[axis] - min[axis]) axis = 1;
        if (max[2] - min[2] > max[axis] - min[axis]) axis = 2;
        const sub = Array.from(order.subarray(s, e)).sort((a, b) => cen[a * 3 + axis] - cen[b * 3 + axis]);
        order.set(sub, s);
        const m = (s + e) >> 1;
        node.l = build(s, m);
        node.r = build(m, e);
      }
      return id;
    };
    if (nt) build(0, nt);
    this.order = order;
    this.nodes = nodes;
    this.box = new Float64Array(nodes.length * 6);
    this.refit(this.pos);
  }
  refit(pos) {
    this.pos = pos;
    const box = this.box, idx = this.idx, order = this.order;
    for (let n = this.nodes.length - 1; n >= 0; n--) {
      const nd = this.nodes[n], o = n * 6;
      let x0 = 1e30, y0 = 1e30, z0 = 1e30, x1 = -1e30, y1 = -1e30, z1 = -1e30;
      if (nd.l < 0) {
        for (let i = nd.s; i < nd.e; i++) for (let k = 0; k < 3; k++) {
          const v = idx[order[i] * 3 + k] * 3;
          const x = pos[v], y = pos[v + 1], z = pos[v + 2];
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
          if (z < z0) z0 = z; if (z > z1) z1 = z;
        }
      } else {
        const a = nd.l * 6, b = nd.r * 6;
        x0 = Math.min(box[a], box[b]); y0 = Math.min(box[a + 1], box[b + 1]); z0 = Math.min(box[a + 2], box[b + 2]);
        x1 = Math.max(box[a + 3], box[b + 3]); y1 = Math.max(box[a + 4], box[b + 4]); z1 = Math.max(box[a + 5], box[b + 5]);
      }
      box[o] = x0; box[o + 1] = y0; box[o + 2] = z0; box[o + 3] = x1; box[o + 4] = y1; box[o + 5] = z1;
    }
  }
  bounds() { return this.nodes.length ? this.box.subarray(0, 6) : [0, 0, 0, 0, 0, 0]; }
  // 射线 o + d*t，t∈(tmin,tmax]
  intersect(ox, oy, oz, dx, dy, dz, tmax = 1e30, tmin = 1e-6) {
    if (!this.nodes.length) return null;
    const box = this.box, pos = this.pos, idx = this.idx, order = this.order;
    const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12);
    let best = tmax, tri = -1, bu = 0, bv = 0;
    const stack = [0];
    while (stack.length) {
      const n = stack.pop();
      const o = n * 6;
      let a = (box[o] - ox) * ix, b = (box[o + 3] - ox) * ix;
      let t0 = Math.min(a, b), t1 = Math.max(a, b);
      a = (box[o + 1] - oy) * iy; b = (box[o + 4] - oy) * iy;
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
      a = (box[o + 2] - oz) * iz; b = (box[o + 5] - oz) * iz;
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
      if (t1 < t0 || t1 < 0 || t0 > best) continue;
      const nd = this.nodes[n];
      if (nd.l >= 0) { stack.push(nd.l, nd.r); continue; }
      for (let i = nd.s; i < nd.e; i++) {
        const f = order[i] * 3;
        const i0 = idx[f] * 3, i1 = idx[f + 1] * 3, i2 = idx[f + 2] * 3;
        const e1x = pos[i1] - pos[i0], e1y = pos[i1 + 1] - pos[i0 + 1], e1z = pos[i1 + 2] - pos[i0 + 2];
        const e2x = pos[i2] - pos[i0], e2y = pos[i2 + 1] - pos[i0 + 1], e2z = pos[i2 + 2] - pos[i0 + 2];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-12) continue;
        const inv = 1 / det;
        const tx = ox - pos[i0], ty = oy - pos[i0 + 1], tz = oz - pos[i0 + 2];
        const u = (tx * px + ty * py + tz * pz) * inv;
        if (u < -1e-6 || u > 1 + 1e-6) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < -1e-6 || u + v > 1 + 1e-6) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (t > tmin && t < best) { best = t; tri = f / 3; bu = u; bv = v; }
      }
    }
    return tri < 0 ? null : { t: best, tri, u: bu, v: bv };
  }
  faceNormal(tri, pos = this.pos) {
    const idx = this.idx;
    const a = idx[tri * 3] * 3, b = idx[tri * 3 + 1] * 3, c = idx[tri * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  }
  baryPoint(tri, u, v, pos = this.pos) {
    const idx = this.idx;
    const a = idx[tri * 3] * 3, b = idx[tri * 3 + 1] * 3, c = idx[tri * 3 + 2] * 3;
    const w = 1 - u - v;
    return [pos[a] * w + pos[b] * u + pos[c] * v, pos[a + 1] * w + pos[b + 1] * u + pos[c + 1] * v, pos[a + 2] * w + pos[b + 2] * u + pos[c + 2] * v];
  }
}
