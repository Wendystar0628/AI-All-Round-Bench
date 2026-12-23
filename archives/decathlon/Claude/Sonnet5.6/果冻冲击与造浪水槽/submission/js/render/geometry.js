// Procedural meshes: spheres, the work table with its brass rail, tessellation patch.

export function icosphere(subdiv) {
  const t = (1 + Math.sqrt(5)) / 2;
  let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  v = v.map((p) => { const l = Math.hypot(...p); return p.map((c) => c / l); });
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < subdiv; s++) {
    const cache = new Map();
    const mid = (a, b) => {
      const key = a < b ? a * 65536 + b : b * 65536 + a;
      let id = cache.get(key);
      if (id === undefined) {
        const p = [v[a][0] + v[b][0], v[a][1] + v[b][1], v[a][2] + v[b][2]];
        const l = Math.hypot(...p);
        id = v.push(p.map((c) => c / l)) - 1;
        cache.set(key, id);
      }
      return id;
    };
    const nf = [];
    for (const [a, b, c] of f) {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    f = nf;
  }
  return { positions: new Float32Array(v.flat()), indices: new Uint32Array(f.flat()) };
}

// barycentric coordinates of a triangle split into level^2 pieces (non-indexed)
export function baryPatch(level) {
  const out = [];
  const at = (i, j) => [1 - (i + j) / level, i / level, j / level];
  for (let j = 0; j < level; j++) {
    for (let i = 0; i < level - j; i++) {
      out.push(at(i, j), at(i + 1, j), at(i, j + 1));
      if (i < level - j - 1) out.push(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
    }
  }
  return new Float32Array(out.flat());
}

// Box with rounded edges, appended as (position, normal, material) triangles.
function roundedBox(out, cx, cy, cz, hx, hy, hz, r, mat, seg = 4) {
  const faces = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  const h = [hx, hy, hz];
  for (const [n, u, v] of faces) {
    const hn = Math.abs(n[0]) * h[0] + Math.abs(n[1]) * h[1] + Math.abs(n[2]) * h[2];
    const hu = Math.abs(u[0]) * h[0] + Math.abs(u[1]) * h[1] + Math.abs(u[2]) * h[2];
    const hv = Math.abs(v[0]) * h[0] + Math.abs(v[1]) * h[1] + Math.abs(v[2]) * h[2];
    const coords = (half) => {
      const rr = Math.min(r, half);
      const list = [];
      for (let i = 0; i <= seg; i++) list.push(-half + rr * (i / seg));
      for (let i = 0; i <= seg; i++) list.push(half - rr + rr * (i / seg));
      return list;
    };
    const cu = coords(hu), cv = coords(hv);
    const point = (a, b) => {
      const p = [0, 1, 2].map((k) => n[k] * hn + u[k] * a + v[k] * b);
      const inner = p.map((c, k) => Math.max(-(h[k] - r), Math.min(h[k] - r, c)));
      let d = p.map((c, k) => c - inner[k]);
      const l = Math.hypot(...d) || 1;
      d = d.map((c) => c / l);
      return [inner[0] + d[0] * r + cx, inner[1] + d[1] * r + cy, inner[2] + d[2] * r + cz, d[0], d[1], d[2], mat];
    };
    for (let j = 0; j < cv.length - 1; j++) {
      for (let i = 0; i < cu.length - 1; i++) {
        const a = point(cu[i], cv[j]), b = point(cu[i + 1], cv[j]), c = point(cu[i + 1], cv[j + 1]), d = point(cu[i], cv[j + 1]);
        out.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
    }
  }
}

// material ids: 0 stone, 1 brass
export function stageMesh(rimHeight, inner) {
  const out = [];
  const [ix, iz] = inner;
  roundedBox(out, 0, -0.045, 0, ix + 0.05, 0.045, iz + 0.05, 0.016, 0);
  // brass retaining rail
  const t = 0.008, h = rimHeight / 2;
  roundedBox(out, 0, h, -iz - t, ix + 2 * t, h, t, t * 0.9, 1);
  roundedBox(out, 0, h, iz + t, ix + 2 * t, h, t, t * 0.9, 1);
  roundedBox(out, -ix - t, h, 0, t, h, iz, t * 0.9, 1);
  roundedBox(out, ix + t, h, 0, t, h, iz, t * 0.9, 1);
  return new Float32Array(out);
}

export { roundedBox };
