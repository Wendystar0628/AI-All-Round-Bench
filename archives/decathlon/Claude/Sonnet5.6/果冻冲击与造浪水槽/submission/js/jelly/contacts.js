// Contacts between rigid balls and soft surfaces, and between soft pieces.

const bary = new Float64Array(3);

// Closest point on triangle (Ericson); writes barycentric weights into `bary`.
function closestBary(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) { bary[0] = 1; bary[1] = 0; bary[2] = 0; return false; }
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { bary[0] = 0; bary[1] = 1; bary[2] = 0; return false; }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); bary[0] = 1 - v; bary[1] = v; bary[2] = 0; return false; }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) { bary[0] = 0; bary[1] = 0; bary[2] = 1; return false; }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); bary[0] = 1 - w; bary[1] = 0; bary[2] = w; return false; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); bary[0] = 0; bary[1] = 1 - w; bary[2] = w; return false; }
  const den = 1 / (va + vb + vc);
  const v = vb * den, w = vc * den;
  bary[0] = 1 - v - w; bary[1] = v; bary[2] = w;
  return true;
}

// Returns the index of the jelly touched by the ball, or -1.
export function resolveBallSoft(soft, ball, dt) {
  const { x, p, w, tri, bodies } = soft;
  const r = ball.radius;
  const reach = r + 0.085;
  const wb = 1 / ball.mass;
  let touched = -1;
  for (let bi = 0; bi < bodies.length; bi++) {
    const body = bodies[bi];
    const a = body.aabb;
    const m = r + 0.02;
    if (ball.x < a[0] - m || ball.x > a[3] + m || ball.y < a[1] - m || ball.y > a[4] + m || ball.z < a[2] - m || ball.z > a[5] + m) continue;
    for (let t = body.triStart; t < body.triEnd; t++) {
      const i0 = tri[t * 3], i1 = tri[t * 3 + 1], i2 = tri[t * 3 + 2];
      const o0 = i0 * 4, o1 = i1 * 4, o2 = i2 * 4;
      const ax = x[o0], ay = x[o0 + 1], az = x[o0 + 2];
      const ex = ball.x - ax, ey = ball.y - ay, ez = ball.z - az;
      if (ex * ex + ey * ey + ez * ez > reach * reach) continue;
      const bx = x[o1], by = x[o1 + 1], bz = x[o1 + 2], cx = x[o2], cy = x[o2 + 1], cz = x[o2 + 2];
      const inside = closestBary(ball.x, ball.y, ball.z, ax, ay, az, bx, by, bz, cx, cy, cz);
      const b0 = bary[0], b1 = bary[1], b2 = bary[2];
      const qx = ax * b0 + bx * b1 + cx * b2, qy = ay * b0 + by * b1 + cy * b2, qz = az * b0 + bz * b1 + cz * b2;
      const dx = ball.x - qx, dy = ball.y - qy, dz = ball.z - qz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= r * r) continue;
      let fx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      let fy = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      let fz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const fl = Math.sqrt(fx * fx + fy * fy + fz * fz);
      if (fl < 1e-12) continue;
      fx /= fl; fy /= fl; fz /= fl;
      const side = dx * fx + dy * fy + dz * fz;
      let nx, ny, nz, depth;
      const d = Math.sqrt(d2);
      if (side >= 0 && d > 1e-7) {
        nx = dx / d; ny = dy / d; nz = dz / d; depth = r - d;
      } else if (inside && d < r * 0.75) {
        // the centre slipped just behind the skin: push back out along the face
        nx = fx; ny = fy; nz = fz; depth = r - side;
      } else continue;

      const w0 = w[i0], w1 = w[i1], w2 = w[i2];
      const wt = b0 * b0 * w0 + b1 * b1 * w1 + b2 * b2 * w2;
      const lambda = depth / (wt + wb);
      ball.x += nx * wb * lambda; ball.y += ny * wb * lambda; ball.z += nz * wb * lambda;
      const k0 = w0 * b0 * lambda, k1 = w1 * b1 * lambda, k2 = w2 * b2 * lambda;
      x[o0] -= nx * k0; x[o0 + 1] -= ny * k0; x[o0 + 2] -= nz * k0;
      x[o1] -= nx * k1; x[o1 + 1] -= ny * k1; x[o1 + 2] -= nz * k1;
      x[o2] -= nx * k2; x[o2 + 1] -= ny * k2; x[o2 + 2] -= nz * k2;

      // friction between the ball surface and the gel, which also spins the ball
      const rcx = -nx * r, rcy = -ny * r, rcz = -nz * r;
      let rx = ball.x - ball.px + (ball.wy * rcz - ball.wz * rcy) * dt
        - ((x[o0] - p[o0]) * b0 + (x[o1] - p[o1]) * b1 + (x[o2] - p[o2]) * b2);
      let ry = ball.y - ball.py + (ball.wz * rcx - ball.wx * rcz) * dt
        - ((x[o0 + 1] - p[o0 + 1]) * b0 + (x[o1 + 1] - p[o1 + 1]) * b1 + (x[o2 + 1] - p[o2 + 1]) * b2);
      let rz = ball.z - ball.pz + (ball.wx * rcy - ball.wy * rcx) * dt
        - ((x[o0 + 2] - p[o0 + 2]) * b0 + (x[o1 + 2] - p[o1 + 2]) * b1 + (x[o2 + 2] - p[o2 + 2]) * b2);
      const rn = rx * nx + ry * ny + rz * nz;
      rx -= rn * nx; ry -= rn * ny; rz -= rn * nz;
      const rl = Math.sqrt(rx * rx + ry * ry + rz * rz);
      if (rl > 1e-10) {
        const cap = Math.min(rl, ball.friction * depth);
        const tx = rx / rl, ty = ry / rl, tz = rz / rl;
        const lt = cap / (3.5 * wb + wt);
        ball.x -= tx * wb * lt; ball.y -= ty * wb * lt; ball.z -= tz * wb * lt;
        const g = lt * wb / (0.4 * r * dt);
        ball.wx += (ny * tz - nz * ty) * g;
        ball.wy += (nz * tx - nx * tz) * g;
        ball.wz += (nx * ty - ny * tx) * g;
        const h0 = w0 * b0 * lt, h1 = w1 * b1 * lt, h2 = w2 * b2 * lt;
        x[o0] += tx * h0; x[o0 + 1] += ty * h0; x[o0 + 2] += tz * h0;
        x[o1] += tx * h1; x[o1 + 1] += ty * h1; x[o1 + 2] += tz * h1;
        x[o2] += tx * h2; x[o2 + 1] += ty * h2; x[o2 + 2] += tz * h2;
      }
      touched = bi;
    }
  }
  return touched;
}

const THICK = 0.0065;
const MARGIN = 0.012;
const CELL = 0.03;

// Vertex-against-triangle contacts between disconnected pieces (other jellies
// and fragments of a broken one).
export class SoftContacts {
  constructor(soft) {
    this.soft = soft;
    this.pairs = [];
    this.limits = [];
    this.dirty = true;
  }

  invalidate() {
    this.dirty = true;
  }

  broadPhase() {
    const soft = this.soft;
    const { x, rest, tri, triBody, vcomp, vbody, vorig, surfaceVerts } = soft;
    const pairs = this.pairs, limits = this.limits;
    pairs.length = 0;
    limits.length = 0;
    this.dirty = false;
    const nc = soft.componentCount;
    const box = new Float64Array(nc * 6);
    for (let c = 0; c < nc; c++) {
      box[c * 6] = box[c * 6 + 1] = box[c * 6 + 2] = 1e9;
      box[c * 6 + 3] = box[c * 6 + 4] = box[c * 6 + 5] = -1e9;
    }
    for (const v of surfaceVerts) {
      const c = vcomp[v] * 6;
      for (let k = 0; k < 3; k++) {
        const q = x[v * 4 + k];
        if (q < box[c + k]) box[c + k] = q;
        if (q > box[c + 3 + k]) box[c + 3 + k] = q;
      }
    }
    // which components come near each other at all
    const near = new Uint8Array(nc);
    let any = false;
    for (let a = 0; a < nc; a++) {
      for (let b = a + 1; b < nc; b++) {
        let overlap = true;
        for (let k = 0; k < 3; k++) {
          if (box[a * 6 + k] > box[b * 6 + 3 + k] + MARGIN || box[b * 6 + k] > box[a * 6 + 3 + k] + MARGIN) { overlap = false; break; }
        }
        if (overlap) { near[a] = near[b] = 1; any = true; }
      }
    }
    if (!any) return;

    const grid = new Map();
    const key = (i, j, k) => ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
    for (const v of surfaceVerts) {
      if (!near[vcomp[v]]) continue;
      const k = key(Math.floor(x[v * 4] / CELL), Math.floor(x[v * 4 + 1] / CELL), Math.floor(x[v * 4 + 2] / CELL));
      let cell = grid.get(k);
      if (!cell) grid.set(k, (cell = []));
      cell.push(v);
    }
    for (let t = 0; t < soft.ntri; t++) {
      const a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2];
      const comp = vcomp[a];
      if (!near[comp]) continue;
      const i0 = Math.floor((Math.min(x[a * 4], x[b * 4], x[c * 4]) - MARGIN) / CELL);
      const i1 = Math.floor((Math.max(x[a * 4], x[b * 4], x[c * 4]) + MARGIN) / CELL);
      const j0 = Math.floor((Math.min(x[a * 4 + 1], x[b * 4 + 1], x[c * 4 + 1]) - MARGIN) / CELL);
      const j1 = Math.floor((Math.max(x[a * 4 + 1], x[b * 4 + 1], x[c * 4 + 1]) + MARGIN) / CELL);
      const k0 = Math.floor((Math.min(x[a * 4 + 2], x[b * 4 + 2], x[c * 4 + 2]) - MARGIN) / CELL);
      const k1 = Math.floor((Math.max(x[a * 4 + 2], x[b * 4 + 2], x[c * 4 + 2]) + MARGIN) / CELL);
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          for (let k = k0; k <= k1; k++) {
            const cell = grid.get(key(i, j, k));
            if (!cell) continue;
            for (const v of cell) {
              if (vcomp[v] === comp) continue;
              const o = vorig[v];
              if (o === vorig[a] || o === vorig[b] || o === vorig[c]) continue;
              closestBary(x[v * 4], x[v * 4 + 1], x[v * 4 + 2], x[a * 4], x[a * 4 + 1], x[a * 4 + 2], x[b * 4], x[b * 4 + 1], x[b * 4 + 2], x[c * 4], x[c * 4 + 1], x[c * 4 + 2]);
              let d2 = 0;
              for (let m = 0; m < 3; m++) {
                const e = x[v * 4 + m] - (x[a * 4 + m] * bary[0] + x[b * 4 + m] * bary[1] + x[c * 4 + m] * bary[2]);
                d2 += e * e;
              }
              if (d2 > (MARGIN + THICK) * (MARGIN + THICK)) continue;
              // neighbours in the uncut body may legitimately stay very close
              let limit = THICK;
              if (vbody[v] === triBody[t]) {
                closestBary(rest[v * 4], rest[v * 4 + 1], rest[v * 4 + 2], rest[a * 4], rest[a * 4 + 1], rest[a * 4 + 2], rest[b * 4], rest[b * 4 + 1], rest[b * 4 + 2], rest[c * 4], rest[c * 4 + 1], rest[c * 4 + 2]);
                let r2 = 0;
                for (let m = 0; m < 3; m++) {
                  const e = rest[v * 4 + m] - (rest[a * 4 + m] * bary[0] + rest[b * 4 + m] * bary[1] + rest[c * 4 + m] * bary[2]);
                  r2 += e * e;
                }
                limit = Math.min(THICK, Math.sqrt(r2) * 0.85);
              }
              pairs.push(v, a, b, c);
              limits.push(limit);
            }
          }
        }
      }
    }
  }

  solve(dt) {
    if (this.dirty) this.broadPhase();
    const { x, p, w } = this.soft;
    const pairs = this.pairs, limits = this.limits;
    for (let n = 0, m = 0; n < pairs.length; n += 4, m++) {
      const v = pairs[n] * 4, a = pairs[n + 1] * 4, b = pairs[n + 2] * 4, c = pairs[n + 3] * 4;
      const limit = limits[m];
      const px = x[v], py = x[v + 1], pz = x[v + 2];
      const ax = x[a], ay = x[a + 1], az = x[a + 2];
      const bx = x[b], by = x[b + 1], bz = x[b + 2];
      const cx = x[c], cy = x[c + 1], cz = x[c + 2];
      let fx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      let fy = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      let fz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const fl = Math.sqrt(fx * fx + fy * fy + fz * fz);
      if (fl < 1e-12) continue;
      fx /= fl; fy /= fl; fz /= fl;
      const planar = (px - ax) * fx + (py - ay) * fy + (pz - az) * fz;
      if (planar >= limit || planar < -0.022) continue;
      const inside = closestBary(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz);
      const b0 = bary[0], b1 = bary[1], b2 = bary[2];
      let nx, ny, nz, depth;
      if (inside) {
        nx = fx; ny = fy; nz = fz; depth = limit - planar;
      } else {
        const dx = px - (ax * b0 + bx * b1 + cx * b2), dy = py - (ay * b0 + by * b1 + cy * b2), dz = pz - (az * b0 + bz * b1 + cz * b2);
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (planar < 0 || d >= limit || d < 1e-7) continue;
        nx = dx / d; ny = dy / d; nz = dz / d; depth = limit - d;
      }
      if (depth <= 0) continue;
      const i = pairs[n], j = pairs[n + 1], k = pairs[n + 2], l = pairs[n + 3];
      const wv = w[i], w0 = w[j], w1 = w[k], w2 = w[l];
      const lambda = (0.35 * Math.min(depth, 0.004)) / (wv + b0 * b0 * w0 + b1 * b1 * w1 + b2 * b2 * w2);
      x[v] += nx * wv * lambda; x[v + 1] += ny * wv * lambda; x[v + 2] += nz * wv * lambda;
      const k0 = w0 * b0 * lambda, k1 = w1 * b1 * lambda, k2 = w2 * b2 * lambda;
      x[a] -= nx * k0; x[a + 1] -= ny * k0; x[a + 2] -= nz * k0;
      x[b] -= nx * k1; x[b + 1] -= ny * k1; x[b + 2] -= nz * k1;
      x[c] -= nx * k2; x[c + 1] -= ny * k2; x[c + 2] -= nz * k2;
      // tangential damping
      let rx = x[v] - p[v] - ((x[a] - p[a]) * b0 + (x[b] - p[b]) * b1 + (x[c] - p[c]) * b2);
      let ry = x[v + 1] - p[v + 1] - ((x[a + 1] - p[a + 1]) * b0 + (x[b + 1] - p[b + 1]) * b1 + (x[c + 1] - p[c + 1]) * b2);
      let rz = x[v + 2] - p[v + 2] - ((x[a + 2] - p[a + 2]) * b0 + (x[b + 2] - p[b + 2]) * b1 + (x[c + 2] - p[c + 2]) * b2);
      const rn = rx * nx + ry * ny + rz * nz;
      x[v] -= (rx - rn * nx) * 0.08; x[v + 1] -= (ry - rn * ny) * 0.08; x[v + 2] -= (rz - rn * nz) * 0.08;
    }
  }
}
