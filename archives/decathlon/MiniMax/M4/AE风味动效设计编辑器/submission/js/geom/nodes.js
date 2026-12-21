/* 程序节点：节点定义、连线求值（带签名缓存）、几何消费者绑定（显示 / 发射 / 碰撞） */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, G = FM.G, E = FM.E, T = FM.T, Mesh = FM.Mesh, F = FM.F;
  const N = FM.N = {};
  const V = U.v3, m4 = U.m4;

  N.PORT_NAMES = { geo: '几何', field: '场', scalar: '标量', vector: '向量', color: '颜色' };
  N.PORT_COLORS = { geo: '#4da3ff', field: '#c77dff', scalar: '#9aa4b2', vector: '#3ddc97', color: '#ffd166' };
  const P = (type, def, label, extra) => Object.assign({ type: type, def: def, label: label }, extra || {});

  N.TYPES = {
    // ---- 输入 / 生成 ----
    text: {
      name: '文字', cat: '输入', outputs: { out: 'geo' },
      params: { content: P('string', '火', '内容'), font: P('enum', 'Microsoft YaHei', '字体', { options: T.FONTS.map((f) => [f.id, f.name]) }), weight: P('enum', 700, '字重', { options: [[400, '常规'], [700, '粗体']] }), size: P('num', 600, '字号', { min: 1, max: 100000 }), tracking: P('num', 0, '字距'), leading: P('num', 1.2, '行距'), align: P('enum', 'center', '对齐', { options: [['left', '左'], ['center', '中'], ['right', '右']] }) },
      eval(ctx, comp, node, inp, pv) {
        const tx = { content: pv.content, font: pv.font, weight: +pv.weight, align: pv.align, size: M.prop(pv.size), leading: M.prop(pv.leading), tracking: M.prop(pv.tracking) };
        return { out: { kind: 'path', contours: T.textContours(ctx, tx) } };
      },
    },
    path: {
      name: '路径', cat: '输入', outputs: { out: 'geo' },
      params: { shape: P('enum', 'rect', '形状', { options: [['rect', '矩形'], ['ellipse', '椭圆'], ['star', '星形'], ['polygon', '多边形'], ['custom', '自定义路径']] }), size: P('vec', [200, 200, 0], '尺寸'), position: P('vec', [0, 0, 0], '位置'), roundness: P('num', 0, '圆角'), points: P('num', 5, '边数', { min: 3, max: 64, int: true }), innerRadius: P('num', 50, '内半径 %', { min: 0, max: 100 }), rotation: P('num', 0, '旋转'), path: P('path', M.emptyPath(), '路径') },
      eval(ctx, comp, node, inp, pv) {
        let path;
        if (pv.shape === 'custom') path = pv.path;
        if (pv.shape === 'ellipse') path = M.ellipsePath(0, 0, pv.size[0], pv.size[1]);
        else if (pv.shape === 'star') path = M.starPath(0, 0, Math.min(pv.size[0], pv.size[1]) / 2, (Math.min(pv.size[0], pv.size[1]) / 2) * pv.innerRadius / 100, Math.max(3, Math.round(pv.points)), 0);
        else if (pv.shape === 'polygon') path = M.starPath(0, 0, Math.min(pv.size[0], pv.size[1]) / 2, Math.min(pv.size[0], pv.size[1]) / 2, Math.max(3, Math.round(pv.points)), 0);
        else path = M.rectPath(0, 0, pv.size[0], pv.size[1], pv.roundness);
        const cs = G.transformContours(G.flattenPath(path, 0.5), G.affine(pv.position, pv.rotation, [100, 100], null));
        return { out: { kind: 'path', contours: cs } };
      },
    },
    solid: {
      name: '实体', cat: '输入', inputs: { size: 'vector' }, outputs: { out: 'geo' },
      params: { shape: P('enum', 'box', '形状', { options: [['box', '立方体'], ['sphere', '球'], ['cylinder', '圆柱'], ['cone', '圆锥'], ['torus', '圆环']] }), size: P('vec', [200, 200, 200], '尺寸'), bevel: P('num', 0, '倒角'), segments: P('num', 24, '分段', { min: 3, max: 96, int: true }) },
      eval(ctx, comp, node, inp, pv) {
        const s = pv.size, seg = Math.max(3, Math.round(pv.segments));
        let mesh;
        if (pv.shape === 'sphere') mesh = Mesh.sphere(Math.min(s[0], s[1], s[2]) / 2, seg, Math.max(4, Math.round(seg * 0.6)));
        else if (pv.shape === 'cylinder') mesh = Mesh.cylinder(s[0] / 2, s[1], seg, s[2] / 2);
        else if (pv.shape === 'cone') mesh = Mesh.cylinder(s[0] / 2, s[1], seg, 0);
        else if (pv.shape === 'torus') mesh = Mesh.torus(s[0] / 2, Math.max(1, s[1] / 2), seg, Math.max(6, Math.round(seg / 2)));
        else mesh = Mesh.roundedBox(s[0], s[1], s[2], pv.bevel, Math.max(2, Math.round(seg / 4)));
        return { out: { kind: 'mesh', mesh: mesh } };
      },
    },
    layerGeo: {
      name: '图层几何', cat: '输入', outputs: { out: 'geo' }, dynamic: true,
      params: { layerId: P('layer', '', '几何图层') },
      eval(ctx, comp, node, inp, pv) {
        const L = M.layerById(comp, pv.layerId);
        if (!L) return { out: undefined };
        const g = N.layerGeometry(ctx, comp, L);
        return { out: g ? { kind: 'mesh', mesh: g.mesh, world: true, sig: g.sig } : undefined };
      },
    },
    field: { name: '场', cat: '输入', outputs: { out: 'field' }, dynamic: true, params: { fieldId: P('field', '', '场') }, eval(ctx, comp, node, inp, pv) { const f = comp.fields.find((x) => x.id === pv.fieldId); return { out: f ? { kind: 'field', state: E.fieldState(ctx, f), ref: f } : undefined }; } },
    scalar: { name: '标量', cat: '输入', outputs: { out: 'scalar' }, params: { value: P('num', 0, '数值') }, eval(ctx, comp, node, inp, pv) { return { out: { kind: 'scalar', value: pv.value } }; } },
    vector: { name: '向量', cat: '输入', outputs: { out: 'vector' }, params: { value: P('vec', [0, 0, 0], '向量') }, eval(ctx, comp, node, inp, pv) { return { out: { kind: 'vector', value: pv.value } }; } },
    color: { name: '颜色', cat: '输入', outputs: { out: 'color' }, params: { value: P('color', [1, 1, 1, 1], '颜色') }, eval(ctx, comp, node, inp, pv) { return { out: { kind: 'color', value: pv.value } }; } },
    time: { name: '时间', cat: '输入', outputs: { out: 'scalar' }, dynamic: true, params: {}, eval(ctx) { return { out: { kind: 'scalar', value: ctx.time } }; } },
    // ---- 处理 ----
    extrude: {
      name: '挤出', cat: '处理', inputs: { in: 'geo', depth: 'scalar' }, outputs: { out: 'geo' },
      params: { depth: P('num', 100, '深度', { min: 0 }), bevel: P('num', 0, '倒角', { min: 0 }), bevelSegments: P('num', 1, '倒角分段', { min: 1, max: 8, int: true }), maxEdge: P('num', 0, '网格边长（0=不细分）', { min: 0 }) },
      eval(ctx, comp, node, inp, pv) {
        const g = inp.in;
        if (!g || g.kind !== 'path') return { out: g };
        const mesh = Mesh.extrude(g.contours, pv.depth, pv.bevel, { maxEdge: pv.maxEdge, bevelSegments: Math.round(pv.bevelSegments) });
        return { out: { kind: 'mesh', mesh: mesh, contours: g.contours } };
      },
    },
    transform: {
      name: '变换', cat: '处理', inputs: { in: 'geo', position: 'vector', scale: 'scalar' }, outputs: { out: 'geo' },
      params: { position: P('vec', [0, 0, 0], '位置'), rotation: P('vec', [0, 0, 0], '旋转'), scale: P('vec', [100, 100, 100], '缩放 %') },
      eval(ctx, comp, node, inp, pv) {
        const g = inp.in; if (!g) return { out: g };
        let sc = pv.scale;
        if (inp.scale) { const k = inp.scale.value; sc = [sc[0] * k, sc[1] * k, sc[2] * k]; }
        if (g.kind === 'mesh') return { out: { kind: 'mesh', mesh: Mesh.transform(g.mesh, m4.compose([0, 0, 0], pv.position, sc, pv.rotation), 40), contours: g.contours } };
        if (g.kind === 'path') return { out: { kind: 'path', contours: G.transformContours(g.contours, G.affine(pv.position, pv.rotation[2], [sc[0], sc[1]], null)) } };
        if (g.kind === 'points') {
          const m = m4.compose([0, 0, 0], pv.position, sc, pv.rotation);
          return { out: { kind: 'points', pts: g.pts.map((p) => m4.tp3(m, p)), nrm: g.nrm.map((n) => V.norm(m4.td(m, n))) } };
        }
        return { out: g };
      },
    },
    merge: {
      name: '合并', cat: '处理', inputs: { a: 'geo', b: 'geo' }, outputs: { out: 'geo' }, params: {},
      eval(ctx, comp, node, inp) {
        const a = inp.a, b = inp.b;
        if (!a) return { out: b }; if (!b) return { out: a };
        if (a.kind === 'mesh' && b.kind === 'mesh') return { out: { kind: 'mesh', mesh: Mesh.merge([a.mesh, b.mesh]), contours: (a.contours || []).concat(b.contours || []) } };
        const ca = a.kind === 'path' ? a.contours : (a.contours || []), cb = b.kind === 'path' ? b.contours : (b.contours || []);
        return { out: { kind: 'path', contours: ca.concat(cb) } };
      },
    },
    subdivide: {
      name: '细分', cat: '处理', inputs: { in: 'geo' }, outputs: { out: 'geo' },
      params: { maxEdge: P('num', 40, '最大边长', { min: 0.01 }) },
      eval(ctx, comp, node, inp, pv) {
        const g = inp.in; if (!g) return { out: g };
        if (g.kind === 'mesh') return { out: { kind: 'mesh', mesh: Mesh.refine(g.mesh, pv.maxEdge), contours: g.contours } };
        if (g.kind === 'path') return { out: { kind: 'path', contours: G.densify(g.contours, pv.maxEdge) } };
        return { out: g };
      },
    },
    bend: { name: '弯曲', cat: '处理', inputs: { in: 'geo' }, outputs: { out: 'geo' }, params: { amount: P('num', 0, '弯曲角度') }, eval(ctx, comp, node, inp, pv) { const g = inp.in; if (!g || g.kind !== 'mesh') return { out: g }; return { out: { kind: 'mesh', mesh: Mesh.bend(Mesh.copy(g.mesh), pv.amount), contours: g.contours } }; } },
    twist: { name: '扭转', cat: '处理', inputs: { in: 'geo' }, outputs: { out: 'geo' }, params: { angle: P('num', 0, '扭转角度') }, eval(ctx, comp, node, inp, pv) { const g = inp.in; if (!g || g.kind !== 'mesh') return { out: g }; return { out: { kind: 'mesh', mesh: Mesh.twist(Mesh.copy(g.mesh), pv.angle), contours: g.contours } }; } },
    fieldDeform: {
      name: '场变形', cat: '处理', inputs: { in: 'geo', field: 'field', field2: 'field', strength: 'scalar' }, outputs: { out: 'geo' },
      params: { strength: P('num', 1, '强度') },
      eval(ctx, comp, node, inp, pv) {
        const g = inp.in; if (!g) return { out: g };
        const states = [inp.field, inp.field2].filter(Boolean).map((f) => f.state);
        const strength = inp.strength ? inp.strength.value : pv.strength;
        if (!states.length || !strength) return { out: g };
        const L = N.displayLayerOf(comp, node.id);
        const W = L ? E.worldMatrix(ctx, L) : m4.id(), Wi = m4.invert(W);
        const d = [0, 0, 0];
        if (g.kind === 'mesh') {
          const m = Mesh.copy(g.mesh), p = m.pos;
          for (let i = 0; i < p.length; i += 3) {
            const x = p[i], y = p[i + 1], z = p[i + 2];
            d[0] = d[1] = d[2] = 0;
            F.apply(states, [W[0] * x + W[4] * y + W[8] * z + W[12], W[1] * x + W[5] * y + W[9] * z + W[13], W[2] * x + W[6] * y + W[10] * z + W[14]], d);
            p[i] += (Wi[0] * d[0] + Wi[4] * d[1] + Wi[8] * d[2]) * strength;
            p[i + 1] += (Wi[1] * d[0] + Wi[5] * d[1] + Wi[9] * d[2]) * strength;
            p[i + 2] += (Wi[2] * d[0] + Wi[6] * d[1] + Wi[10] * d[2]) * strength;
          }
          Mesh.computeNormals(m, 40);
          return { out: { kind: 'mesh', mesh: m, contours: g.contours } };
        }
        if (g.kind === 'path') {
          const cs = g.contours.map((c) => ({ closed: c.closed, pts: c.pts.map((q) => {
            d[0] = d[1] = d[2] = 0;
            F.apply(states, [W[0] * q[0] + W[4] * q[1] + W[12], W[1] * q[0] + W[5] * q[1] + W[13], W[2] * q[0] + W[6] * q[1] + W[14]], d);
            return [q[0] + (Wi[0] * d[0] + Wi[4] * d[1]) * strength, q[1] + (Wi[1] * d[0] + Wi[5] * d[1]) * strength];
          }) }));
          return { out: { kind: 'path', contours: cs } };
        }
        return { out: g };
      },
    },
    pin: {
      name: '图钉', cat: '处理', inputs: { in: 'geo' }, outputs: { out: 'geo' },
      params: { snap: P('bool', true, '吸附到几何'), pins: P('pins', [], '图钉') },
      eval(ctx, comp, node, inp) {
        const g = inp.in; if (!g || g.kind !== 'mesh') return { out: g };
        const m = Mesh.copy(g.mesh);
        const list = F.pinList(ctx, node, g.mesh);
        F.applyPins(m, list);
        return { out: { kind: 'mesh', mesh: m, contours: g.contours } };
      },
    },
    trim: { name: '修剪路径', cat: '处理', inputs: { in: 'geo' }, outputs: { out: 'geo' }, params: { start: P('num', 0, '起点 %', { min: 0, max: 100 }), end: P('num', 100, '终点 %', { min: 0, max: 100 }), offset: P('num', 0, '偏移 %'), mode: P('enum', 'simultaneous', '方式', { options: [['simultaneous', '同时'], ['sequential', '依次']] }) }, eval(ctx, comp, node, inp, pv) { const g = inp.in; if (!g || g.kind !== 'path') return { out: g }; return { out: { kind: 'path', contours: G.trim(g.contours, pv.start, pv.end, pv.offset, pv.mode) } }; } },
    boolean: { name: '布尔', cat: '处理', inputs: { a: 'geo', b: 'geo' }, outputs: { out: 'geo' }, params: { mode: P('enum', 'union', '运算', { options: [['union', '并集'], ['difference', '差集'], ['intersection', '交集']] }) }, eval(ctx, comp, node, inp, pv) { const a = inp.a, b = inp.b; if (!a || !b || a.kind !== 'path' || b.kind !== 'path') return { out: a || b }; return { out: { kind: 'path', contours: G.booleanOp(a.contours, b.contours, pv.mode) } }; } },
    repeat: {
      name: '重复', cat: '处理', inputs: { in: 'geo' }, outputs: { out: 'geo' },
      params: { copies: P('num', 3, '副本数', { min: 1, max: 200, int: true }), position: P('vec', [60, 0, 0], '位置增量'), rotation: P('vec', [0, 0, 0], '旋转增量'), scale: P('vec', [100, 100, 100], '缩放增量 %') },
      eval(ctx, comp, node, inp, pv) {
        const g = inp.in; if (!g) return { out: g };
        const n = Math.max(1, Math.round(pv.copies)), out = [];
        for (let i = 0; i < n; i++) {
          const pos = [pv.position[0] * i, pv.position[1] * i, pv.position[2] * i], rot = [pv.rotation[0] * i, pv.rotation[1] * i, pv.rotation[2] * i];
          const sc = [Math.pow(pv.scale[0] / 100, i) * 100, Math.pow(pv.scale[1] / 100, i) * 100, Math.pow(pv.scale[2] / 100, i) * 100];
          if (g.kind === 'mesh') out.push(Mesh.transform(g.mesh, m4.compose([0, 0, 0], pos, sc, rot), 40));
          else if (g.kind === 'path') out.push(...G.transformContours(g.contours, G.affine(pos, rot[2], [sc[0], sc[1]], null)));
        }
        if (g.kind === 'mesh') return { out: { kind: 'mesh', mesh: Mesh.merge(out) } };
        if (g.kind === 'path') return { out: { kind: 'path', contours: out } };
        return { out: g };
      },
    },
    distribute: {
      name: '分布点', cat: '生成', inputs: { in: 'geo' }, outputs: { out: 'geo' },
      params: { count: P('num', 50, '点数', { min: 1, max: 20000, int: true }), seed: P('num', 1, '种子', { int: true }) },
      eval(ctx, comp, node, inp, pv) {
        const g = inp.in; if (!g) return { out: g };
        const rnd = U.rng(Math.round(pv.seed) * 7919 + 13), n = Math.max(1, Math.round(pv.count)), pts = [], nrm = [];
        if (g.kind === 'mesh') {
          const m = g.mesh, cum = new Float64Array(m.idx.length / 3);
          let acc = 0;
          for (let f = 0; f < cum.length; f++) { const a = m.idx[f * 3] * 3, b = m.idx[f * 3 + 1] * 3, c = m.idx[f * 3 + 2] * 3; acc += triArea(m.pos, a, b, c); cum[f] = acc; }
          for (let i = 0; i < n; i++) {
            const r = rnd() * acc; let lo = 0, hi = cum.length - 1;
            while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < r) lo = mid + 1; else hi = mid; }
            const a = m.idx[lo * 3] * 3, b = m.idx[lo * 3 + 1] * 3, c = m.idx[lo * 3 + 2] * 3;
            let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
            const w = 1 - u - v;
            pts.push([m.pos[a] * w + m.pos[b] * u + m.pos[c] * v, m.pos[a + 1] * w + m.pos[b + 1] * u + m.pos[c + 1] * v, m.pos[a + 2] * w + m.pos[b + 2] * u + m.pos[c + 2] * v]);
            nrm.push(V.norm([m.nrm[a] * w + m.nrm[b] * u + m.nrm[c] * v, m.nrm[a + 1] * w + m.nrm[b + 1] * u + m.nrm[c + 1] * v, m.nrm[a + 2] * w + m.nrm[b + 2] * u + m.nrm[c + 2] * v]));
          }
        } else if (g.kind === 'path') {
          const lens = g.contours.map((c) => G.length(c)), tot = lens.reduce((a, b) => a + b, 0) || 1;
          for (let i = 0; i < n; i++) {
            let r = rnd() * tot, ci = 0; while (ci < lens.length - 1 && r > lens[ci]) { r -= lens[ci]; ci++; }
            const q = G.pointAt(g.contours[ci], r);
            pts.push([q.p[0], q.p[1], 0]); nrm.push([q.t[1], -q.t[0], 0]);
          }
        } else if (g.kind === 'points') { for (let i = 0; i < n; i++) { const k = Math.min(g.pts.length - 1, Math.floor(rnd() * g.pts.length)); pts.push(g.pts[k]); nrm.push(g.nrm[k]); } }
        return { out: { kind: 'points', pts: pts, nrm: nrm } };
      },
    },
    scatter: {
      name: '散布', cat: '生成', inputs: { points: 'geo', instance: 'geo', scale: 'scalar' }, outputs: { out: 'geo' },
      params: { scale: P('num', 1, '缩放'), seed: P('num', 1, '种子', { int: true }), jitter: P('num', 0, '随机缩放'), align: P('bool', true, '对齐法线') },
      eval(ctx, comp, node, inp, pv) {
        const pts = inp.points, inst = inp.instance;
        if (!pts || pts.kind !== 'points' || !inst || inst.kind !== 'mesh') return { out: inst || pts };
        const rnd = U.rng(Math.round(pv.seed) * 104729 + 7), list = [];
        const base = pv.scale * (inp.scale ? inp.scale.value : 1);
        pts.pts.forEach((p, i) => {
          const n = V.norm(pts.nrm[i] || [0, 0, 1]);
          const s = base * (1 + (rnd() - 0.5) * 2 * pv.jitter);
          let m;
          if (pv.align) {
            const z = n, x = V.norm(V.cross(Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], z)), y = V.cross(z, x);
            m = new Float32Array([x[0] * s, x[1] * s, x[2] * s, 0, y[0] * s, y[1] * s, y[2] * s, 0, z[0] * s, z[1] * s, z[2] * s, 0, p[0], p[1], p[2], 1]);
          } else m = m4.compose([0, 0, 0], p, [s * 100, s * 100, s * 100], [0, 0, 0]);
          list.push(Mesh.transform(inst.mesh, m, 40));
        });
        return { out: { kind: 'mesh', mesh: Mesh.merge(list) } };
      },
    },
    // ---- 消费者 ----
    display: { name: '显示', cat: '使用者', inputs: { in: 'geo', color: 'color' }, outputs: {}, params: { layerId: P('layer', '', '三维几何图层') }, consumer: true },
    emit: { name: '发射', cat: '使用者', inputs: { in: 'geo' }, outputs: {}, params: { layerId: P('layer', '', '粒子图层'), emitterId: P('string', '', '发射器') }, consumer: true },
    collide: { name: '碰撞', cat: '使用者', inputs: { in: 'geo' }, outputs: {}, params: { layerId: P('layer', '', '粒子图层'), colliderId: P('string', '', '碰撞体') }, consumer: true },
    // ---- 节点组 ----
    group: { name: '节点组', cat: '组', inputs: { in: 'geo' }, outputs: { out: 'geo' }, params: {}, eval(ctx, comp, node) { return N.evalGroup(ctx, comp, node); } },
    groupIn: { name: '组输入', cat: '组', outputs: { out: 'geo' }, params: {}, hidden: true },
    groupOut: { name: '组输出', cat: '组', inputs: { in: 'geo' }, outputs: {}, params: {}, hidden: true },
  };
  function triArea(p, a, b, c) {
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  N.triArea = triArea;

  // ---------------- 创建 ----------------
  N.create = function (comp, type, x, y, name) {
    const def = N.TYPES[type];
    const node = M.node(type, name || def.name, x, y);
    for (const k in def.params) node.params[k] = M.prop(U.clone(def.params[k].def));
    for (const k in def.params) if (def.params[k].type === 'pins') node.params[k].value = [];
    comp.nodeGraph.nodes.push(node);
    return node;
  };
  function k2(def, key) { return def.params[key] && def.params[key].type === key; }
  N.pin = function (name) {
    return {
      id: U.uid('pin'), name: name || '图钉', type: 'position',
      position: M.prop([0, 0, 0]), home: M.prop([0, 0, 0]), radius: M.prop(80), strength: M.prop(1), bulge: M.prop(0),
      rotation: M.prop(0), scale: M.prop(100),
    };
  };

  // ---------------- 连线 ----------------
  N.sourceOf = function (graph, nodeId, port) {
    const e = graph.edges.find((x) => x.to === nodeId && x.toPort === port);
    if (!e) return null;
    const node = graph.nodes.find((n) => n.id === e.from);
    return node ? { node: node, port: e.fromPort } : null;
  };
  N.canConnect = function (comp, fromNode, fromPort, toNode, toPort) {
    if (!fromNode || !toNode || fromNode.id === toNode.id) return false;
    const fd = N.TYPES[fromNode.type], td = N.TYPES[toNode.type];
    if (!fd || !td || !fd.outputs[fromPort] || !td.inputs[toPort]) return false;
    if (fd.outputs[fromPort] !== td.inputs[toPort]) return false;
    // 环检测
    const stack = [toNode.id], seen = new Set();
    while (stack.length) {
      const id = stack.pop(); if (id === fromNode.id) return false; if (seen.has(id)) continue; seen.add(id);
      for (const e of comp.nodeGraph.edges) if (e.from === id) stack.push(e.to);
    }
    return true;
  };
  N.connect = function (comp, fromNode, fromPort, toNode, toPort) {
    const g = comp.nodeGraph;
    g.edges = g.edges.filter((e) => !(e.to === toNode.id && e.toPort === toPort)); // 一个输入端口只有一条线
    if (fromNode) g.edges.push(M.edge(fromNode.id, fromPort, toNode.id, toPort));
  };
  N.disconnect = function (comp, edgeId) { comp.nodeGraph.edges = comp.nodeGraph.edges.filter((e) => e.id !== edgeId); };
  N.removeNode = function (comp, nodeId) {
    const g = comp.nodeGraph;
    g.nodes = g.nodes.filter((n) => n.id !== nodeId);
    g.edges = g.edges.filter((e) => e.from !== nodeId && e.to !== nodeId);
  };
  N.describeEdge = function (comp, e) {
    const a = comp.nodeGraph.nodes.find((n) => n.id === e.from), b = comp.nodeGraph.nodes.find((n) => n.id === e.to);
    if (!a || !b) return '';
    const t = N.TYPES[a.type].outputs[e.fromPort];
    return a.name + ' 的输出 → ' + b.name + ' 的输入：传递' + N.PORT_NAMES[t] + '（' + (t === 'geo' ? '轮廓或网格，将被继续处理' : t === 'field' ? '空间场，作用于顶点与粒子' : '数值，驱动参数') + '）';
  };

  // ---------------- 求值 ----------------
  const geoCache = new Map();
  N.worldCache = new Map();
  N.clearCache = () => { geoCache.clear(); N.worldCache.clear(); };
  N.cacheSize = () => geoCache.size;

  function roundVal(v) {
    if (typeof v === 'number') return Math.round(v * 1e5) / 1e5;
    if (Array.isArray(v)) return v.map(roundVal);
    if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = roundVal(v[k]); return o; }
    return v;
  }
  N.paramVals = function (ctx, comp, node) {
    comp = comp.nodeGraph || comp;
    const def = N.TYPES[node.type], pv = {};
    for (const k in def.params) {
      const src = N.sourceOf(comp, node.id, k);
      if (src && def.inputs[k]) {
        const o = N.output(ctx, comp, src.node.id, src.port);
        if (o && o.value !== undefined) { pv[k] = o.value; continue; }
      }
      const prop = node.params[k];
      if (!prop) { pv[k] = def.params[k].def; continue; }
      if (k === 'pins') { pv[k] = (prop.value || []).map((pin) => ({ p: roundVal(E.val(ctx, node, pin.position)), r: roundVal(E.val(ctx, node, pin.radius)), s: roundVal(E.val(ctx, node, pin.strength)), b: roundVal(E.val(ctx, node, pin.bulge)), t: pin.type, ro: roundVal(E.val(ctx, node, pin.rotation)), sc: roundVal(E.val(ctx, node, pin.scale)) })); }
      else pv[k] = roundVal(E.val(ctx, node, prop));
    }
    return pv;
  };

  N.output = function (ctx, graph, nodeId, port) {
    graph = graph.nodeGraph || graph;
    const key = 'nd:' + nodeId + ':' + (port || 'out');
    let r = ctx.geo.get(key);
    if (r !== undefined) return r;
    const node = graph.nodes.find((n) => n.id === nodeId);
    if (!node) return undefined;
    if (node.type === 'groupIn') { r = ctx.geo.get('gin:' + node.id); ctx.geo.set(key, r); return r; }
    const vkey = 'nv:' + nodeId;
    if (ctx.visiting.has(vkey)) throw new Error('节点连线存在循环：' + node.name);
    ctx.visiting.add(vkey);
    let res;
    try { res = N.evalNode(ctx, graph, node); }
    finally { ctx.visiting.delete(vkey); }
    for (const p in res.vals) ctx.geo.set('nd:' + nodeId + ':' + p, res.vals[p]);
    ctx.geo.set('sig:' + nodeId + ':' + (port || 'out'), res.sig);
    return ctx.geo.get(key);
  };
  N.sigOf = function (ctx, nodeId, port) { return ctx.geo.get('sig:' + nodeId + ':' + (port || 'out')) || nodeId; };

  N.evalNode = function (ctx, graph, node) {
    if (node.type === 'group') return N.evalGroup(ctx, graph, node);
    const def = N.TYPES[node.type];
    if (!def || !def.eval) return { vals: {}, sig: node.id + '|none' };
    const pv = N.paramVals(ctx, graph, node);
    const inp = {}, sigs = [];
    for (const port in def.inputs) {
      const src = N.sourceOf(graph, node.id, port);
      if (src) { inp[port] = N.output(ctx, graph, src.node.id, src.port); sigs.push(port + '=' + N.sigOf(ctx, src.node.id, src.port)); }
      else sigs.push(port + '=-');
    }
    const sig = node.id + '|' + node.type + '|' + JSON.stringify(pv) + '|' + sigs.join(';');
    if (def.dynamic) { // 依赖时间或外部对象：不进全局缓存，签名取输出内容
      const out = def.eval(ctx, graph, node, inp, pv) || {};
      const o = out.out;
      const dsig = node.id + '|' + node.type + '|' + (o ? (o.sig || JSON.stringify(roundVal(o.state || o.value || o.mesh || o))) : '-');
      return { vals: out, sig: dsig };
    }
    let out = geoCache.get(sig);
    if (out === undefined) {
      out = def.eval(ctx, graph, node, inp, pv) || {};
      geoCache.set(sig, out);
      if (geoCache.size > 500) geoCache.delete(geoCache.keys().next().value);
    }
    return { vals: out, sig: sig };
  };
  N.evalGroup = function (ctx, graph, node) {
    const inner = node.inner;
    if (!inner) return { vals: { out: undefined }, sig: node.id + '|group' };
    const gin = inner.nodes.find((n) => n.type === 'groupIn'), gout = inner.nodes.find((n) => n.type === 'groupOut');
    const src = N.sourceOf(graph, node.id, 'in');
    const inVal = src ? N.output(ctx, graph, src.node.id, src.port) : undefined;
    const sigIn = src ? N.sigOf(ctx, src.node.id, src.port) : '-';
    if (gin) ctx.geo.set('gin:' + gin.id, inVal);
    let res, sig = sigIn;
    if (gout) { const s = N.sourceOf(inner, gout.id, 'in'); if (s) { res = N.output(ctx, inner, s.node.id, s.port); sig = N.sigOf(ctx, s.node.id, s.port); } }
    return { vals: { out: res }, sig: node.id + '|group|' + sigIn + '|' + sig };
  };

  // 沿下游查找显示节点绑定的图层
  N.displayLayerOf = function (comp, nodeId) {
    const g = comp.nodeGraph, stack = [nodeId], seen = new Set();
    while (stack.length) {
      const id = stack.pop(); if (seen.has(id)) continue; seen.add(id);
      for (const e of g.edges) {
        if (e.from !== id) continue;
        const n = g.nodes.find((x) => x.id === e.to);
        if (!n) continue;
        if (n.type === 'display') { const L = M.layerById(comp, n.params.layerId ? n.params.layerId.value : null); if (L) return L; }
        stack.push(n.id);
      }
    }
    return null;
  };
  N.consumerNode = function (comp, type, layerId, subId) {
    return comp.nodeGraph.nodes.find((n) => n.type === type && n.params.layerId && n.params.layerId.value === layerId && (!subId || (n.params.emitterId && n.params.emitterId.value === subId) || (n.params.colliderId && n.params.colliderId.value === subId))) || null;
  };

  // 几何 → 世界空间
  N.flatMesh = function (contours) {
    const tri = G.triangulate(contours), pos = new Float32Array(tri.pts.length * 3), nrm = new Float32Array(tri.pts.length * 3);
    for (let i = 0; i < tri.pts.length; i++) { pos[i * 3] = tri.pts[i][0]; pos[i * 3 + 1] = tri.pts[i][1]; nrm[i * 3 + 2] = 1; }
    return { pos: pos, nrm: nrm, idx: new Uint32Array(tri.tris) };
  };
  N.worldGeo = function (ctx, comp, nodeId, port, layer) {
    const geo = N.output(ctx, comp.nodeGraph, nodeId, port);
    if (!geo) return null;
    const W = layer ? E.worldMatrix(ctx, layer) : null;
    const sig = N.sigOf(ctx, nodeId, port) + '|' + (layer ? layer.id : '') + '|' + (W ? Array.from(W).map((x) => Math.round(x * 1e4) / 1e4).join(',') : '');
    const key = 'wg:' + sig;
    let g = ctx.geo.get(key);
    if (g !== undefined) return g;
    const cached = N.worldCache.get(sig);
    if (cached !== undefined) { ctx.geo.set(key, cached); return cached; }
    if (geo.kind === 'mesh') {
      const mesh = geo.world ? geo.mesh : (W ? Mesh.transform(geo.mesh, W, 40) : Mesh.copy(geo.mesh));
      g = { kind: 'mesh', mesh: mesh, sig: sig, layer: layer, contours: geo.contours };
    } else if (geo.kind === 'path') {
      const mesh = N.flatMesh(geo.contours);
      g = { kind: 'mesh', mesh: W ? Mesh.transform(mesh, W, false) : mesh, sig: sig, layer: layer, contours: geo.contours };
    } else if (geo.kind === 'points') {
      g = { kind: 'points', pts: geo.pts.map((p) => (W ? m4.tp3(W, p) : p)), nrm: geo.nrm.map((n) => (W ? V.norm(m4.td(W, n)) : n)), sig: sig, layer: layer };
    } else g = null;
    if (g) { N.worldCache.set(sig, g); if (N.worldCache.size > 300) N.worldCache.delete(N.worldCache.keys().next().value); }
    ctx.geo.set(key, g);
    return g;
  };
  // 几何图层最终几何（世界空间）
  N.layerGeometry = function (ctx, comp, layer) {
    const key = 'lg:' + layer.id;
    let g = ctx.geo.get(key);
    if (g !== undefined) return g;
    let node = layer.sourceNode ? comp.nodeGraph.nodes.find((n) => n.id === layer.sourceNode) : null;
    if (!node) node = comp.nodeGraph.nodes.find((n) => n.type === 'display' && n.params.layerId && n.params.layerId.value === layer.id) || null;
    g = null;
    if (node) {
      const src = N.sourceOf(comp.nodeGraph, node.id, 'in');
      if (src) g = N.worldGeo(ctx, comp, src.node.id, src.port, layer);
    }
    ctx.geo.set(key, g);
    return g;
  };
  // 粒子发射器 / 碰撞体引用的几何（世界空间）
  N.boundGeo = function (ctx, comp, node, fallbackLayer) {
    const src = N.sourceOf(comp.nodeGraph, node.id, 'in');
    if (!src) return null;
    const L = N.displayLayerOf(comp, src.node.id) || fallbackLayer || null;
    return N.worldGeo(ctx, comp, src.node.id, src.port, L);
  };
  // 图钉锚点（供表达式引用）
  N.pinAnchor = function (ctx, comp, node, index) {
    const key = 'pa:' + node.id;
    let list = ctx.geo.get(key);
    if (!list) {
      const src = N.sourceOf(comp.nodeGraph, node.id, 'in');
      const geo = src ? N.output(ctx, comp.nodeGraph, src.node.id, src.port) : null;
      list = geo && geo.kind === 'mesh' ? F.pinList(ctx, node, geo.mesh) : (node.params.pins.value || []).map(() => ({ anchor: [0, 0, 0] }));
      ctx.geo.set(key, list);
    }
    return list[index] ? list[index].anchor : [0, 0, 0];
  };
  N.nodeByName = function (comp, name) { return comp.nodeGraph.nodes.find((n) => n.name === name) || null; };
})();
