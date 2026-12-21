/* 空间场（距离衰减 / 噪声 / 旋涡）与图钉变形：同一份场同时作用于几何顶点与粒子 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, G = FM.G, E = FM.E, Mesh = FM.Mesh;
  const F = FM.F = {};
  const V = U.v3;

  function weight(st, p) {
    if (!(st.radius > 0)) return 1;
    const d = Math.hypot(p[0] - st.pos[0], p[1] - st.pos[1], p[2] - st.pos[2]);
    return U.smoothstep(st.radius, 0, d);
  }
  // 位移（世界单位）
  F.displace = function (st, p, out) {
    if (st.enabled === false) return;
    const w = weight(st, p);
    if (w <= 0) return;
    const s = st.strength * w;
    if (st.type === 'falloff') { out[0] += st.direction[0] * s; out[1] += st.direction[1] * s; out[2] += st.direction[2] * s; }
    else if (st.type === 'noise') {
      const f = st.frequency, e = st.evolution, sd = Math.round(st.seed || 1);
      out[0] += U.fbm3(p[0] * f + e * 0.37, p[1] * f, p[2] * f, st.octaves, sd) * s;
      out[1] += U.fbm3(p[0] * f, p[1] * f + e * 0.53 + 31.7, p[2] * f, st.octaves, sd + 7) * s;
      out[2] += U.fbm3(p[0] * f, p[1] * f, p[2] * f + e * 0.71 + 77.3, st.octaves, sd + 13) * s;
    } else if (st.type === 'vortex') {
      const a = st.axis, rx = p[0] - st.pos[0], ry = p[1] - st.pos[1], rz = p[2] - st.pos[2];
      const h = rx * a[0] + ry * a[1] + rz * a[2];
      const px = rx - a[0] * h, py = ry - a[1] * h, pz = rz - a[2] * h;
      const ang = s * U.DEG, c = Math.cos(ang), sn = Math.sin(ang);
      // 绕轴旋转 rp
      const cx = a[1] * pz - a[2] * py, cy = a[2] * px - a[0] * pz, cz = a[0] * py - a[1] * px;
      const qx = px * c + cx * sn, qy = py * c + cy * sn, qz = pz * c + cz * sn;
      const k = 1 - (st.pull || 0) * w;
      out[0] += qx * k - px; out[1] += qy * k - py; out[2] += qz * k - pz;
    }
  };
  // 粒子加速度
  F.accel = function (st, p, out, scale) {
    if (st.enabled === false) return;
    const w = weight(st, p);
    if (w <= 0) return;
    const s = st.strength * w * (scale === undefined ? 1 : scale);
    if (st.type === 'falloff') { out[0] += st.direction[0] * s; out[1] += st.direction[1] * s; out[2] += st.direction[2] * s; }
    else if (st.type === 'noise') {
      const f = st.frequency, e = st.evolution, sd = Math.round(st.seed || 1);
      out[0] += U.fbm3(p[0] * f + e * 0.37, p[1] * f, p[2] * f, st.octaves, sd) * s;
      out[1] += U.fbm3(p[0] * f, p[1] * f + e * 0.53 + 31.7, p[2] * f, st.octaves, sd + 7) * s;
      out[2] += U.fbm3(p[0] * f, p[1] * f, p[2] * f + e * 0.71 + 77.3, st.octaves, sd + 13) * s;
    } else if (st.type === 'vortex') {
      const a = st.axis, rx = p[0] - st.pos[0], ry = p[1] - st.pos[1], rz = p[2] - st.pos[2];
      const h = rx * a[0] + ry * a[1] + rz * a[2];
      const px = rx - a[0] * h, py = ry - a[1] * h, pz = rz - a[2] * h;
      const l = Math.hypot(px, py, pz) || 1;
      // 切向 + 向轴吸引
      out[0] += ((a[1] * pz - a[2] * py) / l - (px / l) * (st.pull || 0)) * s;
      out[1] += ((a[2] * px - a[0] * pz) / l - (py / l) * (st.pull || 0)) * s;
      out[2] += ((a[0] * py - a[1] * px) / l - (pz / l) * (st.pull || 0)) * s;
    }
  };
  F.apply = function (states, p, out, mode) { // 混合多个场
    if (mode === 'accel') { for (const st of states) F.accel(st, p, out); return out; }
    for (const st of states) {
      const tmp = [0, 0, 0];
      F.displace(st, p, tmp);
      if (st.blend === 'max') { if (V.len(tmp) > V.len(out)) { out[0] = tmp[0]; out[1] = tmp[1]; out[2] = tmp[2]; } }
      else if (st.blend === 'subtract') { out[0] -= tmp[0]; out[1] -= tmp[1]; out[2] -= tmp[2]; }
      else { out[0] += tmp[0]; out[1] += tmp[1]; out[2] += tmp[2]; }
    }
    return out;
  };

  // 场对网格顶点的变形（世界空间网格 → 就地修改）
  F.deformMesh = function (mesh, states, strength, toLocal) {
    const p = mesh.pos, d = [0, 0, 0];
    for (let i = 0; i < p.length; i += 3) {
      d[0] = d[1] = d[2] = 0;
      F.apply(states, [p[i], p[i + 1], p[i + 2]], d);
      if (toLocal) { p[i] += d[0] * toLocal[0]; p[i + 1] += d[1] * toLocal[1]; p[i + 2] += d[2] * toLocal[2]; }
      else { p[i] += d[0] * strength; p[i + 1] += d[1] * strength; p[i + 2] += d[2] * strength; }
    }
    return mesh;
  };

  // ---------------- 图钉 ----------------
  // 每个图钉：position（可动画的当前位置）、radius、strength、bulge、type（位置/旋转/缩放）
  // anchor：静止时图钉所在的几何表面点；位移 = position - anchor
  F.pinList = function (ctx, node, mesh) {
    const pins = node.params.pins || [];
    const snap = node.params.snap !== false;
    const bvh = snap && mesh.idx.length ? new Mesh.BVH(mesh.pos, mesh.idx) : null;
    const list = [];
    pins.forEach((pin) => {
      const pos = E.val(ctx, node, pin.position).slice();
      const ref = pin.position.keys.length ? pin.position.keys[0].v : pos;
      let anchor;
      if (bvh) { const c = bvh.closest(ref, 1e9); anchor = c ? c.q : ref.slice(); }
      else anchor = pin.home ? E.val(ctx, node, pin.home).slice() : ref.slice();
      pin._anchor = anchor;
      list.push({
        anchor: anchor, d: V.sub(pos, ref), radius: Math.max(1e-6, E.val(ctx, node, pin.radius)),
        strength: E.val(ctx, node, pin.strength), bulge: E.val(ctx, node, pin.bulge),
        type: pin.type || 'position', rotation: E.val(ctx, node, pin.rotation), scale: E.val(ctx, node, pin.scale),
      });
    });
    return list;
  };
  F.applyPins = function (mesh, list) {
    if (!list.length) return mesh;
    const p = mesh.pos;
    for (let i = 0; i < p.length; i += 3) {
      let ax = 0, ay = 0, az = 0, sum = 0;
      for (const pin of list) {
        const rx = p[i] - pin.anchor[0], ry = p[i + 1] - pin.anchor[1], rz = p[i + 2] - pin.anchor[2];
        const dist = Math.hypot(rx, ry, rz);
        if (dist >= pin.radius * 2) continue;
        const w = U.smoothstep(pin.radius, 0, dist);
        let dx = 0, dy = 0, dz = 0;
        if (pin.type === 'rotation') {
          const a = pin.rotation * U.DEG, c = Math.cos(a), s = Math.sin(a);
          dx = (rx * c - ry * s) - rx; dy = (rx * s + ry * c) - ry;
        } else if (pin.type === 'scale') {
          const k = pin.scale / 100 - 1; dx = rx * k; dy = ry * k; dz = rz * k;
        } else {
          const st = pin.strength; dx = pin.d[0] * st; dy = pin.d[1] * st; dz = pin.d[2] * st;
          if (pin.bulge && dist > pin.radius) {
            const x = (dist - pin.radius) / pin.radius, b = Math.sin(Math.PI * U.clamp(x, 0, 1)) ** 2 * pin.bulge;
            dx -= pin.d[0] * b; dy -= pin.d[1] * b; dz -= pin.d[2] * b;
          }
        }
        ax += dx * w; ay += dy * w; az += dz * w; sum += w;
      }
      if (sum > 0) { const k = 1 / Math.max(1, sum); p[i] += ax * k; p[i + 1] += ay * k; p[i + 2] += az * k; }
    }
    return Mesh.computeNormals(mesh, 40);
  };
})();
