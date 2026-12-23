// 程序节点：类型定义与求值（按接线拉取，几何结果按内容键缓存）
import { findNode } from '../core/eval.js';
import { isProp, P } from '../core/anim.js';
import { uid } from '../core/project.js';
import { hashStr, mulberry, m4ident, m4point, m4invert, m4dir, m4mul, m4translate, m4rotZ, m4scale, DEG } from '../core/math.js';
import { toRegions, regionContours, booleanOp, offsetRegions } from './clip.js';
import { rectPath, ellipsePath, polygonPath, starPath, flattenPath, trimContours, resamplePts, pointInContours, bbox, polyLength, pointAtLength, morphShapes, polylineToPath } from './path.js';
import { extrudeRegions, flatMesh, computeNormals, mergeMeshes } from './mesh.js';
import { applyPins, applyBend, applyTwist, applyField, applySquash, applyNoise } from './deform.js';
import { fieldKey } from './fields.js';
import { writtenContours, writingPlan, writingTip, textContours } from '../text/text.js';
import { evalShape, shapesToContours, shapeSignature } from './shapes.js';

export const TYPE_COLORS = { number: '#aab4be', vector: '#6fb6ff', color: '#f0c75e', geo: '#48c6ae', field: '#d678b8', string: '#c9a86a' };
export const TYPE_NAMES = { number: '标量', vector: '向量', color: '颜色', geo: '几何', field: '场', string: '文字' };

const cache = new Map();
export function memo(key, fn) {
  let v = cache.get(key);
  if (v !== undefined) { cache.delete(key); cache.set(key, v); return v; }
  v = fn();
  cache.set(key, v);
  if (cache.size > 160) cache.delete(cache.keys().next().value);
  return v;
}
export const clearGeomCache = () => cache.clear();
const shortKey = (s) => (s.length < 80 ? s : `${hashStr(s).toString(36)}.${hashStr(s.split('').reverse().join('')).toString(36)}.${s.length}`);

export const pathGeo = (contours, key) => ({ type: 'path', contours, key });
export const solidGeo = (mesh, key, extra) => ({ type: 'solid', mesh, key, ...(extra || {}) });
export function regionsOf(geo) {
  if (!geo) return [];
  if (geo.type === 'mesh2d') return geo.regions;
  if (!geo._regions) geo._regions = toRegions(geo.contours.filter((c) => c.pts.length > 2), 'nonzero');
  return geo._regions;
}

// 场图层 → 求值描述
export function fieldFromLayer(scene, comp, layer, t) {
  if (!layer || !layer.field) return null;
  const f = layer.field;
  const v = (k) => scene.value(comp, layer.id, `field.${k}`, t);
  const m = scene.world(comp, layer, t);
  return {
    type: f.type, shape: f.shape, direction: f.direction, radius: v('radius'), inner: v('inner') / 100, strength: v('strength') / 100,
    frequency: v('frequency'), evolution: v('evolution'), vector: m4dir(m, v('vector')), pull: v('pull'), lift: v('lift'), seed: f.seed || 1,
    m, inv: m4invert(m),
  };
}

// 在几何上应用逐点变形
export function deformGeo(geo, key, fn) {
  if (!geo) return null;
  if (geo.type === 'path') {
    return memo(key, () => pathGeo(geo.contours.map((c) => {
      const pts = resamplePts(c.pts, c.closed, 7);
      const pos = new Float32Array(pts.length * 3);
      pts.forEach((p, i) => { pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; });
      fn(pos, null);
      return { closed: c.closed, pts: pts.map((_, i) => [pos[i * 3], pos[i * 3 + 1]]) };
    }), key));
  }
  if (geo.type === 'solid' || geo.type === 'mesh2d') {
    return memo(key, () => {
      const pos = geo.mesh.pos.slice();
      fn(pos, geo.mesh.nrm);
      const mesh = { pos, idx: geo.mesh.idx, nrm: null };
      computeNormals(mesh);
      return { ...geo, mesh, key, _regions: undefined };
    });
  }
  return geo;
}

const L = (label, extra) => [label, extra];
void L;
const PARAM = (kind, def, label, opts) => ({ kind, def, label, ...(opts || {}) });

export const NODE_TYPES = {
  textIn: {
    name: '文字输入', cat: '输入', outputs: [['text', 'string', '文字'], ['geo', 'geo', '字形轮廓']], inputs: [],
    params: { layer: PARAM('layer', null, '文字图层', { types: ['text'] }) },
    eval(e) {
      const layer = e.layer(e.node.params.layer);
      if (!layer || layer.type !== 'text') throw new Error('请选择一个文字图层');
      const val = (k) => e.scene.value(e.comp, layer.id, `text.${k}`, e.t);
      return {
        text: () => val('source'),
        geo: () => {
          const p = { text: val('source'), font: layer.text.font, size: val('size'), lineHeight: val('lineHeight'), align: layer.text.align, tracking: val('tracking') };
          const key = shortKey(`textIn|${JSON.stringify(p)}`);
          const hit = textContours(p);
          if (hit.pending) return pathGeo(hit.contours, `${key}|pending`);
          return memo(key, () => pathGeo(hit.contours, key));
        },
      };
    },
  },
  shapeIn: {
    name: '形状输入', cat: '输入', outputs: [['geo', 'geo', '轮廓']], inputs: [],
    params: { layer: PARAM('layer', null, '形状图层', { types: ['shape'] }) },
    eval(e) {
      const layer = e.layer(e.node.params.layer);
      if (!layer || !layer.shape) throw new Error('请选择一个形状图层');
      return {
        geo: () => {
          const shapes = evalShape(e.scene, e.comp, layer, e.t);
          const key = `shapeIn|${layer.id}|${shapeSignature(shapes)}`;
          return memo(key, () => pathGeo(shapesToContours(shapes), key));
        },
      };
    },
  },
  geoIn: {
    name: '实体输入', cat: '输入', outputs: [['geo', 'geo', '实体']], inputs: [],
    params: { layer: PARAM('layer', null, '三维几何图层', { types: ['geo'] }) },
    eval(e) {
      const layer = e.layer(e.node.params.layer);
      if (!layer || !layer.geo) throw new Error('请选择一个三维几何图层');
      return { geo: () => { const r = e.hooks.layerGeometry(e.scene, e.comp, layer, e.t, e.visiting); return r ? solidGeo(r.mesh, r.key) : null; } };
    },
  },
  primitive: {
    name: '基本图形', cat: '生成', outputs: [['geo', 'geo', '轮廓']], inputs: [],
    params: {
      kind: PARAM('enum', 'ellipse', '类型', { options: [['rect', '矩形'], ['ellipse', '椭圆'], ['polygon', '多边形'], ['star', '星形'], ['spiral', '螺旋线'], ['line', '直线']] }),
      width: PARAM('num', 300, '宽'), height: PARAM('num', 300, '高'), sides: PARAM('num', 6, '边数'), inner: PARAM('num', 50, '内径 %'),
      x: PARAM('num', 0, 'X'), y: PARAM('num', 0, 'Y'),
    },
    eval(e) {
      return {
        geo: () => {
          const [k, w, h, n, inner, x, y] = ['kind', 'width', 'height', 'sides', 'inner', 'x', 'y'].map((p) => e.p(p));
          const key = `prim|${k},${w},${h},${n},${inner},${x},${y}`;
          return memo(key, () => {
            let c;
            if (k === 'rect') c = [flattenPath(rectPath(w, h, 0, x, y))];
            else if (k === 'ellipse') c = [flattenPath(ellipsePath(w, h, x, y), 0.25)];
            else if (k === 'polygon') c = [flattenPath(polygonPath(Math.max(3, Math.round(n)), w / 2, x, y))];
            else if (k === 'star') c = [flattenPath(starPath(Math.max(3, Math.round(n)), w / 2, (w / 2) * (inner / 100), x, y))];
            else if (k === 'line') c = [{ pts: [[x - w / 2, y], [x + w / 2, y]], closed: false }];
            else {
              const pts = [];
              const turns = Math.max(1, n);
              for (let i = 0; i <= turns * 48; i++) { const u = i / (turns * 48), a = u * turns * Math.PI * 2; pts.push([x + Math.cos(a) * (w / 2) * u, y + Math.sin(a) * (h / 2) * u]); }
              c = [{ pts, closed: false }];
            }
            return pathGeo(c, key);
          });
        },
      };
    },
  },
  writing: {
    name: '笔画书写', cat: '生成', inputs: [['text', 'string', '文字']],
    outputs: [['geo', 'geo', '已写轮廓'], ['tip', 'vector', '笔尖'], ['drawing', 'number', '运笔中']],
    params: { text: PARAM('str', '永', '文字（未接线时）'), progress: PARAM('num', 100, '书写进度 %', { port: true }), size: PARAM('num', 600, '字号') },
    eval(e) {
      const text = () => String(e.in('text') ?? e.p('text'));
      const prog = () => Math.max(0, Math.min(100, e.p('progress'))) / 100;
      return {
        geo: () => {
          const s = text(), size = e.p('size'), g = prog();
          const r = writtenContours(s, size, g);
          const key = `writing|${s}|${size}|${Math.round(g * 20000)}${r.pending ? '|pending' : ''}`;
          return r.pending ? pathGeo(r.contours, key) : memo(key, () => pathGeo(r.contours, key));
        },
        tip: () => { const plan = writingPlan(text(), e.p('size')); const t = writingTip(plan, prog()); return [t.pos[0], t.pos[1], 0]; },
        drawing: () => writingTip(writingPlan(text(), e.p('size')), prog()).drawing,
      };
    },
  },
  boolean: {
    name: '布尔运算', cat: '处理', inputs: [['a', 'geo', 'A'], ['b', 'geo', 'B']], outputs: [['geo', 'geo', '结果']],
    params: { mode: PARAM('enum', 'union', '方式', { options: [['union', '并集'], ['difference', '差集 A−B'], ['intersection', '交集'], ['xor', '异或']] }) },
    eval(e) {
      return {
        geo: () => {
          const a = e.in('a'), b = e.in('b'), m = e.p('mode');
          if (!a && !b) return null;
          const key = shortKey(`bool|${m}|${a?.key}|${b?.key}`);
          return memo(key, () => pathGeo(regionContours(booleanOp(a ? regionContours(regionsOf(a)) : [], b ? regionContours(regionsOf(b)) : [], m, 'nonzero', 'nonzero')), key));
        },
      };
    },
  },
  merge: {
    name: '合并几何', cat: '处理', inputs: [['a', 'geo', 'A'], ['b', 'geo', 'B'], ['c', 'geo', 'C']], outputs: [['geo', 'geo', '结果']], params: {},
    eval(e) {
      return {
        geo: () => {
          const list = ['a', 'b', 'c'].map((k) => e.in(k)).filter(Boolean);
          if (!list.length) return null;
          const key = shortKey(`merge|${list.map((g) => g.key).join('|')}`);
          return memo(key, () => {
            if (list.every((g) => g.type === 'path')) return pathGeo(list.flatMap((g) => g.contours), key);
            const meshes = list.map((g) => (g.type === 'path' ? flatMesh(regionsOf(g)) : g.mesh));
            return solidGeo(mergeMeshes(meshes), key);
          });
        },
      };
    },
  },
  offset: {
    name: '偏移路径', cat: '处理', inputs: [['geo', 'geo', '轮廓']], outputs: [['geo', 'geo', '结果']],
    params: { amount: PARAM('num', 10, '偏移量', { port: true }) },
    eval(e) {
      return {
        geo: () => {
          const g = e.in('geo'); if (!g) return null;
          need(g, 'path');
          const d = e.p('amount'), key = shortKey(`offset|${d}|${g.key}`);
          return memo(key, () => pathGeo(regionContours(offsetRegions(regionContours(regionsOf(g)), d, 'round', 'nonzero')), key));
        },
      };
    },
  },
  round: {
    name: '圆角平滑', cat: '处理', inputs: [['geo', 'geo', '轮廓']], outputs: [['geo', 'geo', '结果']],
    params: { radius: PARAM('num', 12, '半径', { port: true }) },
    eval(e) {
      return {
        geo: () => {
          const g = e.in('geo'); if (!g) return null;
          need(g, 'path');
          const r = Math.max(0, e.p('radius')), key = shortKey(`round|${r}|${g.key}`);
          return memo(key, () => {
            let c = regionContours(regionsOf(g));
            if (r > 0) for (const [d, j] of [[-r, 'miter'], [r, 'round'], [r, 'miter'], [-r, 'round']]) c = regionContours(offsetRegions(c, d, j, 'nonzero'));
            return pathGeo(c, key);
          });
        },
      };
    },
  },
  trim: {
    name: '修剪路径', cat: '处理', inputs: [['geo', 'geo', '路径']], outputs: [['geo', 'geo', '结果']],
    params: { start: PARAM('num', 0, '开始 %', { port: true }), end: PARAM('num', 100, '结束 %', { port: true }), offset: PARAM('num', 0, '偏移 °') },
    eval(e) {
      return {
        geo: () => {
          const g = e.in('geo'); if (!g) return null;
          need(g, 'path');
          const s = e.p('start'), en = e.p('end'), o = e.p('offset'), key = shortKey(`trim|${s},${en},${o}|${g.key}`);
          return memo(key, () => pathGeo(trimContours(g.contours, s, en, o), key));
        },
      };
    },
  },
  transform: {
    name: '几何变换', cat: '处理', inputs: [['geo', 'geo', '几何']], outputs: [['geo', 'geo', '结果']],
    params: { translate: PARAM('vec3', [0, 0, 0], '平移', { port: true }), rotate: PARAM('num', 0, '旋转 °', { port: true }), scale: PARAM('num', 100, '缩放 %', { port: true }) },
    eval(e) {
      return {
        geo: () => {
          const g = e.in('geo'); if (!g) return null;
          const tr = e.p('translate'), r = e.p('rotate'), s = e.p('scale') / 100;
          const m = m4mul(m4translate(tr[0], tr[1], tr[2] || 0), m4mul(m4rotZ(r * DEG), m4scale(s, s, s)));
          const key = shortKey(`xf|${tr},${r},${s}|${g.key}`);
          if (g.type === 'points') return memo(key, () => ({ type: 'points', key, pts: g.pts.map((q) => { const w = m4point(m, [q.p[0], q.p[1], 0]); return { ...q, p: [w[0], w[1]], a: q.a + r * DEG }; }) }));
          if (g.type === 'path') return memo(key, () => pathGeo(g.contours.map((c) => ({ closed: c.closed, pts: c.pts.map((p) => { const w = m4point(m, [p[0], p[1], 0]); return [w[0], w[1]]; }) })), key));
          return deformGeo(g, key, (pos) => { for (let i = 0; i < pos.length; i += 3) { const w = m4point(m, [pos[i], pos[i + 1], pos[i + 2]]); pos[i] = w[0]; pos[i + 1] = w[1]; pos[i + 2] = w[2]; } });
        },
      };
    },
  },
  noise: {
    name: '噪声位移', cat: '处理', inputs: [['geo', 'geo', '几何']], outputs: [['geo', 'geo', '结果']],
    params: { amount: PARAM('num', 8, '幅度', { port: true }), frequency: PARAM('num', 12, '频率'), evolution: PARAM('num', 0, '演化', { port: true }), seed: PARAM('num', 1, '种子') },
    eval(e) {
      return {
        geo: () => {
          const g = e.in('geo'); if (!g) return null;
          const a = e.p('amount'), f = e.p('frequency'), v = e.p('evolution'), s = e.p('seed');
          return deformGeo(g, shortKey(`noise|${a},${f},${v},${s}|${g.key}`), (pos, nrm) => applyNoise(pos, g.type === 'path' ? null : nrm, { amount: a, frequency: f, evolution: v, seed: s }));
        },
      };
    },
  },
  morph: {
    name: '形状形变', cat: '处理', inputs: [['a', 'geo', 'A'], ['b', 'geo', 'B']], outputs: [['geo', 'geo', '结果']],
    params: { t: PARAM('num', 50, '进度 %', { port: true }) },
    eval(e) {
      return {
        geo: () => {
          const a = e.in('a'), b = e.in('b'); if (!a || !b) return a || b || null;
          need(a, 'path'); need(b, 'path');
          const u = Math.max(0, Math.min(1, e.p('t') / 100));
          const prep = memo(shortKey(`morphprep|${a.key}|${b.key}`), () => {
            const conv = (g) => g.contours.filter((c) => c.pts.length > 2).map((c) => polylineToPath(resamplePts(c.pts, c.closed, 18), c.closed));
            return { a: conv(a), b: conv(b) };
          });
          const key = shortKey(`morph|${Math.round(u * 10000)}|${a.key}|${b.key}`);
          return memo(key, () => pathGeo(morphShapes(prep.a, prep.b, u).map((p) => flattenPath(p)), key));
        },
      };
    },
  },
  repeat: {
    name: '线性阵列', cat: '生成', inputs: [['geo', 'geo', '几何']], outputs: [['geo', 'geo', '结果']],
    params: { copies: PARAM('num', 4, '数量', { port: true }), offset: PARAM('vec2', [120, 0], '间距', { port: true }), rotation: PARAM('num', 0, '递增旋转 °'), scale: PARAM('num', 100, '递增缩放 %') },
    eval(e) {
      return {
        geo: () => {
          const g = e.in('geo'); if (!g) return null;
          need(g, 'path');
          const n = Math.max(0, Math.min(100, Math.round(e.p('copies')))), off = e.p('offset'), rot = e.p('rotation') * DEG, sc = e.p('scale') / 100;
          const key = shortKey(`repeat|${n},${off},${rot},${sc}|${g.key}`);
          return memo(key, () => {
            const out = [];
            for (let i = 0; i < n; i++) {
              const s = Math.pow(sc, i), c = Math.cos(rot * i) * s, sn = Math.sin(rot * i) * s;
              for (const ct of g.contours) out.push({ closed: ct.closed, pts: ct.pts.map((p) => [p[0] * c - p[1] * sn + off[0] * i, p[0] * sn + p[1] * c + off[1] * i]) });
            }
            return pathGeo(out, key);
          });
        },
      };
    },
  },
  radial: {
    name: '径向阵列', cat: '生成', inputs: [['geo', 'geo', '几何']], outputs: [['geo', 'geo', '结果']],
    params: { count: PARAM('num', 8, '数量', { port: true }), radius: PARAM('num', 300, '半径', { port: true }), start: PARAM('num', 0, '起始角 °', { port: true }) },
    eval(e) {
      return {
        geo: () => {
          const g = e.in('geo'); if (!g) return null;
          need(g, 'path');
          const n = Math.max(0, Math.min(200, Math.round(e.p('count')))), r = e.p('radius'), st = e.p('start') * DEG;
          const key = shortKey(`radial|${n},${r},${st}|${g.key}`);
          return memo(key, () => {
            const out = [];
            for (let i = 0; i < n; i++) {
              const a = st + (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
              for (const ct of g.contours) out.push({ closed: ct.closed, pts: ct.pts.map((p) => { const x = p[0], y = p[1] - r; return [x * c - y * s, x * s + y * c]; }) });
            }
            return pathGeo(out, key);
          });
        },
      };
    },
  },
  along: {
    name: '沿路径分布', cat: '生成', inputs: [['path', 'geo', '路径']], outputs: [['points', 'geo', '点']],
    params: { count: PARAM('num', 24, '数量', { port: true }), offset: PARAM('num', 0, '偏移 %', { port: true }) },
    eval(e) {
      return {
        points: () => {
          const g = e.in('path'); if (!g) return null;
          need(g, 'path');
          const n = Math.max(1, Math.min(2000, Math.round(e.p('count')))), off = e.p('offset') / 100;
          const key = shortKey(`along|${n},${off}|${g.key}`);
          return memo(key, () => {
            const lens = g.contours.map(polyLength), total = lens.reduce((a, b) => a + b, 0);
            const pts = [];
            for (let i = 0; i < n; i++) {
              let s = ((((i / n + off) % 1) + 1) % 1) * total, k = 0;
              while (k < lens.length - 1 && s > lens[k]) { s -= lens[k]; k++; }
              if (!g.contours[k]) break;
              const r = pointAtLength(g.contours[k], s);
              pts.push({ p: r.p, a: Math.atan2(r.tan[1], r.tan[0]) });
            }
            return { type: 'points', pts, key };
          });
        },
      };
    },
  },
  scatter: {
    name: '内部散点', cat: '生成', inputs: [['geo', 'geo', '区域']], outputs: [['points', 'geo', '点']],
    params: { count: PARAM('num', 60, '数量', { port: true }), seed: PARAM('num', 3, '种子') },
    eval(e) {
      return {
        points: () => {
          const g = e.in('geo'); if (!g) return null;
          need(g, 'path');
          const n = Math.max(1, Math.min(3000, Math.round(e.p('count')))), seed = e.p('seed');
          const key = shortKey(`scatter|${n},${seed}|${g.key}`);
          return memo(key, () => {
            const b = bbox(g.contours), r = mulberry(seed * 977 + 13), pts = [];
            for (let i = 0; i < n * 30 && pts.length < n; i++) {
              const x = b.x0 + r() * b.w, y = b.y0 + r() * b.h;
              if (pointInContours(x, y, g.contours)) pts.push({ p: [x, y], a: r() * Math.PI * 2 });
            }
            return { type: 'points', pts, key };
          });
        },
      };
    },
  },
  instance: {
    name: '复制到点', cat: '生成', inputs: [['geo', 'geo', '实例'], ['points', 'geo', '点']], outputs: [['geo', 'geo', '结果']],
    params: { scale: PARAM('num', 100, '缩放 %', { port: true }), align: PARAM('bool', true, '沿切向对齐') },
    eval(e) {
      return {
        geo: () => {
          const g = e.in('geo'), p = e.in('points'); if (!g || !p) return null;
          need(g, 'path');
          if (p.type !== 'points') throw new Error('“点”端口需要点集几何');
          const s = e.p('scale') / 100, al = e.p('align');
          const key = shortKey(`inst|${s},${al}|${g.key}|${p.key}`);
          return memo(key, () => {
            const out = [];
            for (const q of p.pts) {
              const c = Math.cos(al ? q.a : 0) * s, sn = Math.sin(al ? q.a : 0) * s;
              for (const ct of g.contours) out.push({ closed: ct.closed, pts: ct.pts.map((v) => [v[0] * c - v[1] * sn + q.p[0], v[0] * sn + v[1] * c + q.p[1]]) });
            }
            return pathGeo(out, key);
          });
        },
      };
    },
  },
  triangulate: {
    name: '三角网格化', cat: '处理', inputs: [['geo', 'geo', '轮廓']], outputs: [['geo', 'geo', '网格']],
    params: { density: PARAM('num', 22, '网格边长') },
    eval(e) {
      return {
        geo: () => {
          const g = e.in('geo'); if (!g) return null;
          need(g, 'path');
          const h = Math.max(6, e.p('density')), key = shortKey(`tri|${h}|${g.key}`);
          return memo(key, () => { const regions = regionsOf(g); return { type: 'mesh2d', mesh: flatMesh(regions, h), regions, key }; });
        },
      };
    },
  },
  pins: {
    name: '图钉变形', cat: '变形', inputs: [['geo', 'geo', '几何']], outputs: [['geo', 'geo', '结果']],
    params: {}, hasPins: true,
    eval(e) {
      return {
        geo: () => {
          const g = e.in('geo'); if (!g) return null;
          const pins = (e.node.params.pins || []).map((pin) => {
            const v = (k) => e.scene.value(e.comp, e.node.id, `params.pins.${pin.id}.${k}`, e.t);
            return { p: pin.rest, q: v('position'), rot: v('rotation'), scale: v('scale'), radius: pin.radius, type: pin.type };
          });
          const key = shortKey(`pins|${JSON.stringify(pins)}|${g.key}`);
          return deformGeo(g, key, (pos) => applyPins(pos, pins));
        },
      };
    },
  },
  extrude: {
    name: '挤出', cat: '生成', inputs: [['geo', 'geo', '轮廓']], outputs: [['geo', 'geo', '实体']],
    params: { depth: PARAM('num', 80, '深度', { port: true }), bevel: PARAM('num', 6, '倒角', { port: true }), segments: PARAM('num', 3, '倒角段数') },
    eval(e) {
      return {
        geo: () => {
          const g = e.in('geo'); if (!g) return null;
          if (g.type === 'solid') throw new Error('输入已经是实体，挤出需要轮廓或二维网格');
          const depth = e.p('depth'), bevel = e.p('bevel'), seg = e.p('segments');
          const key = shortKey(`extrude|${Math.round(depth * 20) / 20},${Math.round(bevel * 20) / 20},${seg}|${g.key}`);
          return memo(key, () => solidGeo(extrudeRegions(regionsOf(g), { depth, bevel, bevelSegments: seg }), key));
        },
      };
    },
  },
  bend: {
    name: '弯曲', cat: '变形', inputs: [['geo', 'geo', '几何']], outputs: [['geo', 'geo', '结果']],
    params: { axis: PARAM('enum', 'x', '轴向', { options: [['x', 'X'], ['y', 'Y']] }), angle: PARAM('num', 45, '角度 °', { port: true }), length: PARAM('num', 600, '长度') },
    eval(e) {
      return { geo: () => { const g = e.in('geo'); if (!g) return null; const a = e.p('axis'), an = e.p('angle'), len = e.p('length'); return deformGeo(g, shortKey(`bend|${a},${an},${len}|${g.key}`), (pos) => applyBend(pos, { axis: a, angle: an, length: len })); } };
    },
  },
  twist: {
    name: '扭转', cat: '变形', inputs: [['geo', 'geo', '几何']], outputs: [['geo', 'geo', '结果']],
    params: { axis: PARAM('enum', 'y', '轴向', { options: [['x', 'X'], ['y', 'Y'], ['z', 'Z']] }), angle: PARAM('num', 45, '角度 °', { port: true }), length: PARAM('num', 600, '长度') },
    eval(e) {
      return { geo: () => { const g = e.in('geo'); if (!g) return null; const a = e.p('axis'), an = e.p('angle'), len = e.p('length'); return deformGeo(g, shortKey(`twist|${a},${an},${len}|${g.key}`), (pos) => applyTwist(pos, { axis: a, angle: an, length: len })); } };
    },
  },
  fieldDeform: {
    name: '场变形', cat: '变形', inputs: [['geo', 'geo', '几何'], ['field', 'field', '场']], outputs: [['geo', 'geo', '结果']],
    params: {
      mode: PARAM('enum', 'vector', '位移方向', { options: [['field', '场方向'], ['normal', '沿法线'], ['vector', '指定向量']] }),
      strength: PARAM('num', 40, '强度', { port: true }), vector: PARAM('vec3', [0, 0, 1], '向量', { port: true }),
      squash: PARAM('num', 0, '挤压 %', { port: true }),
    },
    eval(e) {
      return {
        geo: () => {
          const g = e.in('geo'); if (!g) return null;
          const f = e.in('field'); if (!f) return g;
          const mode = e.p('mode'), s = e.p('strength'), vec = e.p('vector'), sq = e.p('squash');
          if (Math.abs(s) < 1e-6 && Math.abs(sq) < 1e-6) return g;
          const key = shortKey(`fdef|${mode},${s},${vec},${sq}|${fieldKey(f)}|${e.matrix.map((v) => Math.round(v * 100))}|${g.key}`);
          return deformGeo(g, key, (pos, nrm) => {
            if (sq) applySquash(pos, f, { amount: sq, axis: 'z', matrix: e.matrix, pivot: meshMax(g, 2) });
            applyField(pos, nrm, f, { strength: s, mode, vector: vec, matrix: e.matrix });
          });
        },
      };
    },
  },
  number: {
    name: '数值', cat: '数值', inputs: [], outputs: [['out', 'number', '值']], params: { value: PARAM('num', 1, '值') },
    eval(e) { return { out: () => e.p('value') }; },
  },
  vector: {
    name: '向量', cat: '数值', inputs: [], outputs: [['out', 'vector', '向量']], params: { value: PARAM('vec3', [0, 0, 0], '值') },
    eval(e) { return { out: () => e.p('value') }; },
  },
  color: {
    name: '颜色', cat: '数值', inputs: [], outputs: [['out', 'color', '颜色']], params: { value: PARAM('color', [1, 0.5, 0.2], '值') },
    eval(e) { return { out: () => e.p('value') }; },
  },
  time: {
    name: '时间', cat: '数值', inputs: [], outputs: [['out', 'number', '秒']], params: {},
    eval(e) { return { out: () => e.t }; },
  },
  math: {
    name: '运算', cat: '数值', inputs: [], outputs: [['out', 'number', '结果']],
    params: { op: PARAM('enum', 'mul', '运算', { options: [['add', 'A+B'], ['sub', 'A−B'], ['mul', 'A×B'], ['div', 'A÷B'], ['min', '最小'], ['max', '最大'], ['sin', 'sin(A)×B'], ['mod', 'A 取余 B']] }), a: PARAM('num', 1, 'A', { port: true }), b: PARAM('num', 1, 'B', { port: true }) },
    eval(e) {
      return {
        out: () => {
          const a = e.p('a'), b = e.p('b');
          switch (e.p('op')) {
            case 'add': return a + b; case 'sub': return a - b; case 'mul': return a * b; case 'div': return b ? a / b : 0;
            case 'min': return Math.min(a, b); case 'max': return Math.max(a, b); case 'sin': return Math.sin(a) * b; default: return b ? a % b : 0;
          }
        },
      };
    },
  },
  remap: {
    name: '范围映射', cat: '数值', inputs: [], outputs: [['out', 'number', '结果']],
    params: { v: PARAM('num', 0, '输入', { port: true }), inMin: PARAM('num', 0, '输入下限'), inMax: PARAM('num', 1, '输入上限'), outMin: PARAM('num', 0, '输出下限'), outMax: PARAM('num', 100, '输出上限'), clamp: PARAM('bool', true, '钳制') },
    eval(e) {
      return { out: () => { let u = (e.p('v') - e.p('inMin')) / ((e.p('inMax') - e.p('inMin')) || 1); if (e.p('clamp')) u = Math.max(0, Math.min(1, u)); return e.p('outMin') + (e.p('outMax') - e.p('outMin')) * u; } };
    },
  },
  combine: {
    name: '合成向量', cat: '数值', inputs: [], outputs: [['out', 'vector', '向量']],
    params: { x: PARAM('num', 0, 'X', { port: true }), y: PARAM('num', 0, 'Y', { port: true }), z: PARAM('num', 0, 'Z', { port: true }) },
    eval(e) { return { out: () => [e.p('x'), e.p('y'), e.p('z')] }; },
  },
  separate: {
    name: '分解向量', cat: '数值', inputs: [['v', 'vector', '向量']], outputs: [['x', 'number', 'X'], ['y', 'number', 'Y'], ['z', 'number', 'Z']], params: {},
    eval(e) { const v = () => e.in('v') || [0, 0, 0]; return { x: () => v()[0], y: () => v()[1], z: () => v()[2] || 0 }; },
  },
  mixColor: {
    name: '颜色混合', cat: '数值', inputs: [], outputs: [['out', 'color', '颜色']],
    params: { a: PARAM('color', [0.2, 0.2, 0.2], 'A', { port: true }), b: PARAM('color', [1, 0.6, 0.2], 'B', { port: true }), t: PARAM('num', 50, '比例 %', { port: true }) },
    eval(e) { return { out: () => { const a = e.p('a'), b = e.p('b'), u = e.p('t') / 100; return a.map((x, i) => x + (b[i] - x) * u); } }; },
  },
  fieldIn: {
    name: '场输入', cat: '场', inputs: [], outputs: [['field', 'field', '场']],
    params: { layer: PARAM('layer', null, '场图层', { types: ['field'] }) },
    eval(e) {
      return { field: () => { const l = e.layer(e.node.params.layer); if (!l || !l.field) throw new Error('请选择一个场图层'); return fieldFromLayer(e.scene, e.comp, l, e.t); } };
    },
  },
  fieldMix: {
    name: '场混合', cat: '场', inputs: [['a', 'field', 'A'], ['b', 'field', 'B']], outputs: [['field', 'field', '场']],
    params: { mode: PARAM('enum', 'add', '混合', { options: [['add', '相加'], ['multiply', '相乘'], ['max', '取大'], ['min', '取小'], ['subtract', '相减']] }) },
    eval(e) {
      return { field: () => { const a = e.in('a'), b = e.in('b'); if (!a) return b; if (!b) return a; return { type: 'mix', mode: e.p('mode'), a, b }; } };
    },
  },
  output: {
    name: '几何输出', cat: '输出', inputs: [['geo', 'geo', '几何']], outputs: [['geo', 'geo', '几何']], params: {},
    eval(e) { return { geo: () => e.in('geo') }; },
  },
  group: {
    name: '节点组', cat: '组', inputs: [], outputs: [], params: {},
    eval(e) {
      const node = e.node;
      const out = {};
      for (const o of node.outs) {
        out[o.name] = () => {
          const bind = new Map();
          for (const i of node.ins) for (const tg of i.targets) bind.set(`${tg.node}.${tg.port}`, () => e.in(i.name));
          return evalPort({ ...e.ctx, graph: node.subgraph, bindings: bind, memoNodes: new Map() }, o.from.node, o.from.port);
        };
      }
      return out;
    },
  },
};
function need(g, type) { if (g.type !== type) throw new Error(`该节点需要${type === 'path' ? '轮廓路径' : '实体'}几何，接入的是${{ path: '轮廓', solid: '实体', mesh2d: '二维网格', points: '点集' }[g.type]}`); }
function meshMax(g, axis) {
  if (g.type === 'path') return 0;
  let m = -Infinity;
  const pos = g.mesh.pos;
  for (let i = axis; i < pos.length; i += 3) if (pos[i] > m) m = pos[i];
  return isFinite(m) ? m : 0;
}

export function nodeDef(node) { return NODE_TYPES[node.type]; }
export function nodeInputs(node) {
  if (node.type === 'group') return node.ins.map((i) => [i.name, i.type, i.label]);
  const def = NODE_TYPES[node.type];
  const list = [...def.inputs];
  for (const [k, p] of Object.entries(def.params)) if (p.port && !list.some((x) => x[0] === k)) list.push([k, p.kind === 'num' ? 'number' : p.kind === 'color' ? 'color' : p.kind === 'str' ? 'string' : 'vector', p.label]);
  return list;
}
export function nodeOutputs(node) {
  if (node.type === 'group') return node.outs.map((o) => [o.name, o.type, o.label]);
  return NODE_TYPES[node.type].outputs;
}

export const nodeErrors = new Map();

function evalPort(ctx, nodeId, port) {
  const node = ctx.graph.nodes[nodeId];
  if (!node) return null;
  let outs = ctx.memoNodes.get(nodeId);
  if (!outs) {
    const def = NODE_TYPES[node.type];
    const inputDefs = nodeInputs(node);
    const env = {
      node, ctx, scene: ctx.scene, comp: ctx.comp, t: ctx.t, matrix: ctx.matrix, hooks: ctx.hooks, visiting: ctx.visiting,
      layer: (id) => ctx.comp.layers.find((l) => l.id === id),
      in: (name) => {
        const bound = ctx.bindings && ctx.bindings.get(`${nodeId}.${name}`);
        if (bound) return bound();
        const link = node.inputs && node.inputs[name];
        if (!link) return null;
        if (!inputDefs.some((i) => i[0] === name)) return null;
        const key = `${link.node}>${nodeId}`;
        if (ctx.visiting.has(key)) throw new Error('节点连线形成了环');
        ctx.visiting.add(key);
        try { return evalPort(ctx, link.node, link.port); } finally { ctx.visiting.delete(key); }
      },
      p: (name) => {
        const pd = def.params[name];
        if (pd && pd.port) {
          const v = env.in(name);
          if (v !== null && v !== undefined) return pd.kind.startsWith('vec') && typeof v === 'number' ? [v, v, v] : v;
        }
        const prop = node.params[name];
        if (isProp(prop)) return ctx.scene.value(ctx.comp, node.id, `params.${name}`, ctx.t);
        return prop !== undefined ? prop : pd.def;
      },
    };
    outs = def.eval(env);
    ctx.memoNodes.set(nodeId, outs);
  }
  const thunk = outs[port];
  if (!thunk) return null;
  try {
    const v = thunk();
    nodeErrors.delete(nodeId);
    return v;
  } catch (err) {
    if (!err._node) { err._node = nodeId; nodeErrors.set(nodeId, err.message); }
    throw err;
  }
}

/** 求某节点某输出端口的值；matrix 为使用者的世界矩阵（场变形用） */
export function evalNode(scene, comp, nodeId, port, t, opts = {}) {
  const node = findNode(comp.graph, nodeId);
  if (!node) return null;
  let graph = comp.graph;
  const locate = (g) => {
    if (g.nodes[nodeId]) return g;
    for (const n of Object.values(g.nodes)) if (n.subgraph) { const r = locate(n.subgraph); if (r) return r; }
    return null;
  };
  graph = locate(comp.graph) || graph;
  const ctx = { scene, comp, graph, t, matrix: opts.matrix || m4ident(), memoNodes: new Map(), visiting: opts.visiting || new Set(), hooks: opts.hooks || defaultHooks, bindings: null };
  const outs = nodeOutputs(node);
  port = port || (outs.find((o) => o[1] === 'geo') || outs[0] || [])[0];
  try { return evalPort(ctx, nodeId, port); }
  catch (e) { nodeErrors.set(e._node || nodeId, e.message); return null; }
}
export const defaultHooks = { layerGeometry: null };

export function createNode(project, type, x = 0, y = 0) {
  const def = NODE_TYPES[type];
  const node = { id: uid(project, 'n'), type, name: def.name, x, y, params: {}, inputs: {} };
  for (const [k, p] of Object.entries(def.params)) {
    if (p.kind === 'layer') node.params[k] = p.def;
    else node.params[k] = P(p.kind, Array.isArray(p.def) ? p.def.slice() : p.def);
  }
  if (def.hasPins) node.params.pins = [];
  return node;
}
export function canConnect(graph, fromId, fromPort, toId, toPort) {
  if (fromId === toId) return '不能连接自身';
  const a = graph.nodes[fromId], b = graph.nodes[toId];
  if (!a || !b) return '节点不存在';
  const out = nodeOutputs(a).find((o) => o[0] === fromPort), inp = nodeInputs(b).find((i) => i[0] === toPort);
  if (!out || !inp) return '端口不存在';
  if (out[1] !== inp[1] && !(out[1] === 'number' && inp[1] === 'vector')) return `类型不匹配：${TYPE_NAMES[out[1]]} → ${TYPE_NAMES[inp[1]]}`;
  // 环检测：from 的上游不能包含 to
  const seen = new Set();
  const reaches = (id) => {
    if (id === toId) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return Object.values(graph.nodes[id]?.inputs || {}).some((l) => l && reaches(l.node));
  };
  if (reaches(fromId)) return '连接会形成环';
  return null;
}
