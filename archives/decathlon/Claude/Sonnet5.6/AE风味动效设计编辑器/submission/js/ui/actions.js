// 编辑命令：所有入口（菜单、快捷键、面板、画布）共用
import { store } from '../core/store.js';
import { newLayer, addComp, newShapeItem, newShapeOp, newEffect, newMask, newPin, newAnimator, newDeformer, newEmitter, newAttractor, uid, EFFECTS, LAYER_TYPES, fovFromZoom } from '../core/project.js';
import { P, isProp, hasKeys, setKey, removeKeyById, applyEase, cloneVal, findKey, newKeyId, sortKeys } from '../core/anim.js';
import { m4ident, m4mul, m4invert, m4point, DEG } from '../core/math.js';
import { createNode } from '../geom/nodes.js';
import { rectPath, ellipsePath, starPath, polygonPath } from '../geom/path.js';
import { toast } from './dom.js';

const C = () => store.comp;

function insertLayer(layer, { select = true } = {}) {
  const comp = C();
  let at = 0;
  if (store.selection.length) {
    const idx = store.selection.map((id) => comp.layers.findIndex((l) => l.id === id)).filter((i) => i >= 0);
    if (idx.length) at = Math.min(...idx);
  }
  if (layer.type === 'audio') at = comp.layers.length;
  comp.layers.splice(at, 0, layer);
  if (select) { store.selection = [layer.id]; store.selectedKeys = []; }
  return layer;
}
function makeLayer(type, opts) { return newLayer(store.project, C(), type, opts); }
const done = (l) => { store.emit('selection'); return l; };

export function addLayer(type, opts = {}, label = `新建${LAYER_TYPES[type].name}`) {
  return done(store.commit(label, () => insertLayer(makeLayer(type, opts))));
}
export function addShape(kind = 'rect', opts = {}) {
  return done(store.commit('新建形状', () => {
    const l = makeLayer('shape', { name: { rect: '矩形', ellipse: '椭圆', polygon: '多边形', star: '星形', path: '路径' }[kind] + ` ${C().layers.filter((x) => x.type === 'shape').length + 1}` });
    l.shape.items.push(newShapeItem(store.project, kind, opts.item || {}));
    if (opts.position) l.transform.position.value = opts.position;
    if (opts.fillOn !== undefined) l.shape.fill.on = opts.fillOn;
    if (opts.strokeOn !== undefined) l.shape.stroke.on = opts.strokeOn;
    return insertLayer(l);
  }));
}
export function addShapeItem(layerId, kind, opts) {
  return store.commit('添加图形', () => {
    const l = store.layer(layerId);
    const it = newShapeItem(store.project, kind, opts);
    l.shape.items.push(it);
    return it;
  });
}
export function addShapeOp(layerId, type) {
  store.commit('添加形状算子', () => store.layer(layerId).shape.ops.push(newShapeOp(store.project, type)));
}
export function addText(text = '文字', position) {
  return done(store.commit('新建文字', () => {
    const l = makeLayer('text', { text });
    l.name = text.split('\n')[0].slice(0, 12) || '文字';
    if (position) l.transform.position.value = position;
    return insertLayer(l);
  }));
}
export function addCamera() {
  return done(store.commit('新建摄像机', () => insertLayer(makeLayer('camera', { name: '摄像机' }))));
}
export function addLight(lightType) {
  return done(store.commit('新建灯光', () => insertLayer(makeLayer('light', { lightType, name: lightType === 'point' ? '点光' : '平行光' }))));
}
export function addField(fieldType) {
  return done(store.commit('新建空间场', () => insertLayer(makeLayer('field', { fieldType }))));
}
export function addAudio(instrument) {
  return done(store.commit('新建音色', () => {
    const l = makeLayer('audio', { instrument });
    l.audio.notes = `0:x`;
    l.inPoint = store.frameTime();
    l.name = `音色 · ${instrument}`;
    return insertLayer(l);
  }));
}
export function addParticles() {
  return done(store.commit('新建粒子', () => insertLayer(makeLayer('particles', {}))));
}
// 从所选图层生成三维实体；无选择则创建基本体
export function addGeo(primitive) {
  const src = !primitive && store.primary;
  return done(store.commit('新建三维几何', () => {
    if (src && ['shape', 'text', 'solid'].includes(src.type)) {
      const l = makeLayer('geo', { source: { type: 'layer', layerId: src.id }, name: `${src.name} 实体` });
      l.transform = JSON.parse(JSON.stringify(src.transform));
      l.parent = src.parent; l.parentOffset = src.parentOffset ? src.parentOffset.slice() : null;
      src.visible = false;
      return insertLayer(l);
    }
    const l = makeLayer('geo', { primitive: primitive || 'box', name: { box: '立方体', rounded: '圆角块', sphere: '球体', cylinder: '圆柱', torus: '圆环', plane: '平面' }[primitive || 'box'] });
    return insertLayer(l);
  }));
}
export function addGeoFromNode(nodeId) {
  return done(store.commit('节点输出到实体图层', () => {
    const l = makeLayer('geo', { source: { type: 'node', nodeId }, name: `节点实体 ${C().layers.filter((x) => x.type === 'geo').length + 1}` });
    return insertLayer(l);
  }));
}

// ---------- 删除 / 复制 ----------
export function deleteLayers(ids = store.selection) {
  if (!ids.length) return;
  const set = new Set(ids);
  store.commit('删除图层', () => {
    const comp = C();
    for (const l of comp.layers) {
      if (!set.has(l.id) && l.parent && set.has(l.parent)) setParentRaw(comp, l, null);
      if (l.matte && set.has(l.matte.layer)) l.matte = null;
    }
    comp.layers = comp.layers.filter((l) => !set.has(l.id));
  });
  store.selection = [];
  store.selectedKeys = [];
  store.emit('selection');
}
export function duplicateLayers(ids = store.selection) {
  if (!ids.length) return;
  const added = [];
  store.commit('复制图层', () => {
    const comp = C();
    const ordered = comp.layers.filter((l) => ids.includes(l.id));
    const map = new Map();
    for (const l of ordered) {
      const c = JSON.parse(JSON.stringify(l));
      c.id = uid(store.project, 'L');
      c.name = `${l.name} 副本`;
      map.set(l.id, c.id);
      comp.layers.splice(comp.layers.indexOf(l), 0, c);
      added.push(c);
    }
    for (const c of added) if (c.parent && map.has(c.parent)) c.parent = map.get(c.parent);
  });
  store.selection = added.map((l) => l.id);
  store.emit('selection');
}
let layerClip = null;
export function copyLayers() {
  layerClip = store.selectedLayers().map((l) => JSON.stringify(l));
  if (layerClip.length) toast(`已复制 ${layerClip.length} 个图层`);
}
export function pasteLayers() {
  if (!layerClip || !layerClip.length) return;
  const added = [];
  store.commit('粘贴图层', () => {
    const comp = C();
    for (const s of layerClip.slice().reverse()) {
      const c = JSON.parse(s);
      const old = c.id;
      c.id = uid(store.project, 'L');
      if (c.parent && !comp.layers.some((l) => l.id === c.parent)) c.parent = null;
      if (c.matte && !comp.layers.some((l) => l.id === c.matte.layer)) c.matte = null;
      void old;
      comp.layers.unshift(c);
      added.push(c);
    }
  });
  store.selection = added.map((l) => l.id);
  store.emit('selection');
}
export function moveLayerTo(id, index) {
  store.commit('调整图层顺序', () => {
    const comp = C();
    const i = comp.layers.findIndex((l) => l.id === id);
    if (i < 0) return;
    const [l] = comp.layers.splice(i, 1);
    comp.layers.splice(Math.max(0, Math.min(comp.layers.length, index > i ? index - 1 : index)), 0, l);
  });
}
export function nudgeLayerOrder(delta) {
  const comp = C();
  const id = store.selection[store.selection.length - 1];
  const i = comp.layers.findIndex((l) => l.id === id);
  if (i < 0) return;
  moveLayerTo(id, delta < 0 ? i - 1 : i + 2);
}

// ---------- 父级 ----------
const isDescendant = (comp, id, ofId) => {
  let cur = comp.layers.find((l) => l.id === id);
  const seen = new Set();
  while (cur && cur.parent && !seen.has(cur.id)) {
    seen.add(cur.id);
    if (cur.parent === ofId) return true;
    cur = comp.layers.find((l) => l.id === cur.parent);
  }
  return false;
};
// 设置/解除父级并保持当前画面
export function setParentRaw(comp, child, parentId, t = store.time) {
  const scene = store.scene;
  scene.clear();
  const oldPM = scene.parentMatrix(comp, child, t);
  let newPM = m4ident();
  if (parentId) newPM = scene.world(comp, comp.layers.find((l) => l.id === parentId), t);
  const D = m4mul(m4invert(newPM), oldPM); // 需要施加在子层本地变换之前的增量
  const tr = child.transform;
  const eps = 1e-4;
  const sx = Math.hypot(D[0], D[1], D[2]), sy = Math.hypot(D[4], D[5], D[6]), sz = Math.hypot(D[8], D[9], D[10]);
  const planar = Math.abs(D[2]) < eps && Math.abs(D[6]) < eps && Math.abs(D[8]) < eps && Math.abs(D[9]) < eps;
  const ortho = Math.abs(D[0] * D[4] + D[1] * D[5]) < 1e-3 * sx * sy;
  const positive = D[0] * D[5] - D[1] * D[4] > 0 && D[10] > 0;
  const uniform = Math.abs(sx - sy) < 1e-4 * Math.max(1, sx);
  const theta = Math.atan2(D[1], D[0]) / DEG;
  const noRot = !hasKeys(tr.rotation) && !tr.rotation.expr && Math.abs(tr.rotation.value) < eps;
  const exprFree = !tr.position.expr && !tr.rotation.expr && !tr.scale.expr;
  const foldable = exprFree && planar && ortho && positive && (uniform || (noRot && Math.abs(theta) < eps))
    && (!child.threeD || (uniform && Math.abs(sz - sx) < 1e-4) || (Math.abs(sx - 1) < 1e-4 && Math.abs(sy - 1) < 1e-4))
    && !['camera', 'light'].includes(child.type);
  child.parent = parentId;
  if (foldable && !child.parentOffset) {
    const each = (prop, fn) => {
      if (hasKeys(prop)) for (const k of prop.keys) k.v = fn(k.v);
      prop.value = fn(prop.value);
    };
    const mapPos = (v) => { const p = m4point(D, [v[0], v[1], child.threeD ? v[2] || 0 : 0]); return [p[0], p[1], child.threeD ? p[2] : v[2] || 0]; };
    const mapVec = (v) => [D[0] * v[0] + D[4] * v[1], D[1] * v[0] + D[5] * v[1], (v[2] || 0) * sz];
    each(tr.position, mapPos);
    if (hasKeys(tr.position)) for (const k of tr.position.keys) { if (k.si) k.si = mapVec(k.si); if (k.so) k.so = mapVec(k.so); }
    each(tr.rotation, (v) => v + theta);
    each(tr.scale, (v) => [v[0] * sx, v[1] * sy, (v[2] ?? 100) * (child.threeD ? sz : 1)]);
    child.parentOffset = null;
  } else {
    const offset = child.parentOffset ? m4mul(D, m4ident()) : D;
    const off = child.parentOffset ? m4mul(m4invert(newPM), oldPM) : offset;
    const isId = off.every((v, i) => Math.abs(v - m4ident()[i]) < 1e-6);
    child.parentOffset = isId ? null : off;
  }
  scene.clear();
}
export function setParent(childIds, parentId) {
  const comp = C();
  store.commit(parentId ? '设置父级' : '解除父级', () => {
    for (const id of Array.isArray(childIds) ? childIds : [childIds]) {
      const child = comp.layers.find((l) => l.id === id);
      if (!child || child.id === parentId || child.parent === parentId) continue;
      if (parentId && isDescendant(comp, parentId, child.id)) { toast('不能把子层设为父级（会形成循环）', 'warn'); continue; }
      setParentRaw(comp, child, parentId);
    }
  });
}

// ---------- 预合成 ----------
export function precompose(name) {
  const comp = C();
  const ids = store.selection.filter((id) => comp.layers.some((l) => l.id === id));
  if (!ids.length) { toast('请先选择要预合成的图层', 'warn'); return null; }
  let result = null;
  store.commit('预合成', (project) => {
    const idx = ids.map((id) => comp.layers.findIndex((l) => l.id === id));
    const lo = Math.min(...idx), hi = Math.max(...idx);
    const visual = (l) => !['camera', 'light', 'null', 'field', 'audio'].includes(l.type);
    const moving = new Set(ids);
    let added = 0;
    for (let i = lo; i <= hi; i++) if (!moving.has(comp.layers[i].id) && visual(comp.layers[i])) { moving.add(comp.layers[i].id); added++; }
    // 轨道遮罩源随行
    for (const l of comp.layers) if (moving.has(l.id) && l.matte) moving.add(l.matte.layer);
    const movingLayers = comp.layers.filter((l) => moving.has(l.id));
    const inner = addComp(project, { name: name || `预合成 ${project.compOrder.length}`, width: comp.width, height: comp.height, fps: comp.fps, duration: comp.duration, bg: comp.bg.slice(), bgAlpha: 0, motionBlur: comp.motionBlur });
    inner.shutterAngle = comp.shutterAngle; inner.shutterPhase = comp.shutterPhase;
    inner.env = JSON.parse(JSON.stringify(comp.env));
    inner.graph = JSON.parse(JSON.stringify(comp.graph));

    // 依赖收集：父级链、几何源、发射/碰撞体、场
    const byId = (id) => comp.layers.find((l) => l.id === id);
    const deps = (l) => {
      const out = [];
      if (l.parent) out.push([l.parent, 'parent']);
      if (l.geo) {
        if (l.geo.source.type === 'layer') out.push([l.geo.source.layerId, 'geo']);
        for (const d of l.geo.deformers) if (d.field) out.push([d.field, 'field']);
        if (l.geo.material.heatField) out.push([l.geo.material.heatField, 'field']);
      }
      if (l.particles) {
        for (const e of l.particles.emitters) { if (e.source) out.push([e.source, 'geo']); if (e.weightField) out.push([e.weightField, 'field']); }
        for (const c of l.particles.collision.colliders) out.push([c, 'geo']);
        for (const f of l.particles.fields) out.push([f.layer, 'field']);
      }
      return out;
    };
    const nodeLayers = [];
    const walkNodes = (g) => { for (const nd of Object.values(g.nodes)) { if (nd.params.layer) nodeLayers.push(nd.params.layer); if (nd.subgraph) walkNodes(nd.subgraph); } };
    if (movingLayers.some((l) => l.geo?.source.type === 'node' || l.particles)) walkNodes(comp.graph);
    const copies = new Map();
    const needCopy = (id, kind) => {
      if (moving.has(id) || copies.has(id)) return;
      const src = byId(id);
      if (!src) return;
      const c = JSON.parse(JSON.stringify(src));
      if (kind === 'parent') { c.visible = false; }
      else if (!['field', 'null'].includes(c.type)) c.visible = false;
      copies.set(id, c);
      for (const [d, k] of deps(src)) needCopy(d, k);
    };
    for (const l of movingLayers) for (const [d, k] of deps(l)) needCopy(d, k);
    for (const id of nodeLayers) needCopy(id, 'geo');

    // 表达式跨合成引用改写
    const rewrite = (layers, outsideNames, compName) => {
      const fix = (o) => {
        if (!o || typeof o !== 'object') return;
        if (isProp(o) && o.expr) o.expr = o.expr.replace(/thisComp\.layer\(\s*(["'“])(.*?)(["'”])\s*\)/g, (m, q1, nm) => (outsideNames.has(nm) ? `comp("${compName}").layer("${nm}")` : m));
        for (const k in o) if (typeof o[k] === 'object') fix(o[k]);
      };
      layers.forEach(fix);
    };
    const staying = comp.layers.filter((l) => !moving.has(l.id));
    const stayNames = new Set(staying.map((l) => l.name));
    const moveNames = new Set(movingLayers.map((l) => l.name));
    for (const c of copies.values()) stayNames.delete(c.name);
    rewrite(movingLayers, stayNames, comp.name);
    rewrite(staying, moveNames, inner.name);

    // 留在原合成的子层需要保留父级动画
    const parentCopies = new Map();
    const keepParent = (id) => {
      if (parentCopies.has(id) || !moving.has(id)) return;
      const src = byId(id);
      const c = JSON.parse(JSON.stringify(src));
      c.id = uid(project, 'L');
      c.type = 'null'; c.name = `${src.name}（父级保留）`; c.label = LAYER_TYPES.null.color;
      c.effects = []; c.masks = []; c.matte = null; c.visible = false;
      parentCopies.set(id, c);
      if (c.parent) { keepParent(c.parent); if (parentCopies.has(c.parent)) c.parent = parentCopies.get(c.parent).id; }
    };
    for (const l of staying) if (l.parent && moving.has(l.parent)) keepParent(l.parent);
    for (const l of staying) {
      if (l.parent && parentCopies.has(l.parent)) l.parent = parentCopies.get(l.parent).id;
      if (l.matte && moving.has(l.matte.layer)) l.matte = null;
    }

    inner.layers = movingLayers.concat([...copies.values()]);
    const needsCollapse = movingLayers.some((l) => l.threeD || l.type === 'adjustment' || (visual(l) && l.blend !== 'normal'));
    const layer = newLayer(project, comp, 'precomp', { compId: inner.id, name: inner.name });
    layer.precomp.collapse = needsCollapse;
    layer.inPoint = Math.min(...movingLayers.map((l) => l.inPoint));
    layer.outPoint = Math.max(...movingLayers.map((l) => l.outPoint));
    const first = comp.layers.findIndex((l) => moving.has(l.id));
    const before = comp.layers.slice(0, first).filter((l) => !moving.has(l.id)).length;
    comp.layers = staying.slice();
    comp.layers.splice(before, 0, layer);
    comp.layers.push(...parentCopies.values());
    result = layer;
    if (added) toast(`所选图层不连续：已一并纳入中间的 ${added} 个图层以保持画面一致`);
  });
  if (result) { store.selection = [result.id]; store.emit('selection'); toast(`已预合成为「${result.name}」${result.precomp.collapse ? '（已开启折叠变换，三维与混合模式保持原样）' : ''}`); }
  return result;
}
export function addPrecompLayer(compId) {
  const comp = C();
  const target = store.project.comps[compId];
  if (!target) return;
  const contains = (c, id, seen = new Set()) => c.id === id || c.layers.some((l) => l.precomp && !seen.has(l.precomp.compId) && seen.add(l.precomp.compId) && store.project.comps[l.precomp.compId] && contains(store.project.comps[l.precomp.compId], id, seen));
  if (contains(target, comp.id)) { toast('不能引用包含当前合成的合成', 'warn'); return; }
  return done(store.commit('引用合成', () => {
    const l = makeLayer('precomp', { compId, name: target.name });
    l.startTime = store.frameTime();
    l.inPoint = l.startTime;
    l.outPoint = Math.min(comp.duration, l.startTime + target.duration);
    return insertLayer(l);
  }));
}
export function toggleTimeRemap(layerId) {
  store.commit('时间重映射', () => {
    const comp = C(), l = store.layer(layerId);
    if (!l || !l.precomp) return;
    const inner = store.project.comps[l.precomp.compId];
    if (!l.precomp.timeRemapOn) {
      l.precomp.timeRemapOn = true;
      const prop = l.precomp.timeRemap;
      delete prop.keys;
      const a = l.inPoint, b = Math.min(l.outPoint, l.startTime + inner.duration * (l.precomp.stretch / 100));
      setKey(prop, a, (a - l.startTime) * (100 / l.precomp.stretch));
      setKey(prop, Math.max(a + 1 / comp.fps, b), (b - l.startTime) * (100 / l.precomp.stretch));
    } else l.precomp.timeRemapOn = false;
  });
}
export function freezeFrame(layerId) {
  store.commit('冻结帧', () => {
    const l = store.layer(layerId);
    const t = store.time;
    const inner = store.scene.innerTime(C(), l, t);
    l.precomp.timeRemapOn = true;
    l.precomp.timeRemap.keys = undefined;
    delete l.precomp.timeRemap.keys;
    delete l.precomp.timeRemap.expr;
    l.precomp.timeRemap.value = inner;
  });
}
export function reverseTime(layerId) {
  store.commit('时间反向', () => {
    const l = store.layer(layerId);
    if (!l.precomp) return;
    const inner = store.project.comps[l.precomp.compId];
    const a = l.inPoint, b = l.outPoint;
    const ta = store.scene.innerTime(C(), l, a), tb = store.scene.innerTime(C(), l, b);
    l.precomp.timeRemapOn = true;
    const prop = l.precomp.timeRemap;
    delete prop.keys;
    setKey(prop, a, Math.max(0, Math.min(inner.duration, tb)));
    setKey(prop, b, Math.max(0, Math.min(inner.duration, ta)));
  });
}

// ---------- 效果 / 蒙版 / 图钉 / 动画器 / 变形器 ----------
export function addEffect(type, ids = store.selection) {
  if (!ids.length) { toast('请先选择图层', 'warn'); return; }
  store.commit(`添加效果 ${EFFECTS[type].name}`, () => {
    for (const id of ids) {
      const l = store.layer(id);
      if (!l || ['camera', 'light', 'audio'].includes(l.type)) continue;
      if (!EFFECTS[type].control && ['null', 'field', 'particles'].includes(l.type)) { toast('该图层类型不支持图像效果（可用调整图层）', 'warn'); continue; }
      const e = newEffect(store.project, type);
      const same = l.effects.filter((x) => x.type === type).length;
      if (same) e.name = `${e.name} ${same + 1}`;
      l.effects.push(e);
    }
  });
  store.emit('selection');
}
export function removeEffect(layerId, effectId) {
  store.commit('删除效果', () => { const l = store.layer(layerId); l.effects = l.effects.filter((e) => e.id !== effectId); });
}
export function moveListItem(list, id, delta) {
  const i = list.findIndex((x) => x.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
}
export function moveEffect(layerId, effectId, delta) {
  store.commit('调整效果顺序', () => moveListItem(store.layer(layerId).effects, effectId, delta));
}
export function addMask(layerId, paths, mode = 'add') {
  return store.commit('添加蒙版', () => {
    const l = store.layer(layerId);
    const m = newMask(store.project, paths, l.masks.length + 1);
    m.mode = mode;
    l.masks.push(m);
    return m;
  });
}
export function addMaskShape(layerId, kind) {
  const l = store.layer(layerId);
  if (!l) { toast('请先选择图层', 'warn'); return; }
  const comp = C();
  const paths = kind === 'ellipse' ? [ellipsePath(comp.width * 0.35, comp.height * 0.45)] : [rectPath(comp.width * 0.35, comp.height * 0.4)];
  addMask(layerId, paths);
  store.emit('selection');
}
export function addPinAt(layerId, localPos, type = 'position') {
  return store.commit('添加图钉', () => {
    const l = store.layer(layerId);
    const p = newPin(store.project, localPos, type);
    p.name = `图钉 ${l.pins.length + 1}`;
    l.pins.push(p);
    return p;
  });
}
export function removePin(layerId, pinId) {
  store.commit('删除图钉', () => { const l = store.layer(layerId); l.pins = l.pins.filter((p) => p.id !== pinId); });
}
export function addAnimator(layerId) {
  store.commit('添加文字动画器', () => {
    const l = store.layer(layerId);
    const a = newAnimator(store.project);
    a.name = `动画器 ${l.text.animators.length + 1}`;
    l.text.animators.push(a);
  });
}
export function addDeformer(layerId, type) {
  store.commit('添加变形器', () => {
    const l = store.layer(layerId);
    const d = newDeformer(store.project, type);
    if (type === 'field' || type === 'squash') {
      const f = C().layers.find((x) => x.type === 'field');
      if (f) d.field = f.id; else toast('先新建一个空间场，再在变形器里选择它', 'warn');
    }
    l.geo.deformers.push(d);
  });
}
export function addEmitter(layerId, type) {
  store.commit('添加发射器', () => {
    const l = store.layer(layerId);
    const e = newEmitter(store.project, type);
    if (type !== 'point') {
      const src = C().layers.find((x) => (type === 'surface' ? x.type === 'geo' : x.type === 'shape'));
      e.source = src ? src.id : null;
    }
    l.particles.emitters.push(e);
  });
}
export function addAttractor(layerId) {
  store.commit('添加吸引点', () => {
    const a = newAttractor(store.project);
    a.position.value = [C().width / 2, C().height / 2, 0];
    store.layer(layerId).particles.attractors.push(a);
  });
}
export function addParticleField(layerId, fieldLayerId) {
  store.commit('粒子连接空间场', () => store.layer(layerId).particles.fields.push({ id: uid(store.project, 'pf'), layer: fieldLayerId, strength: P('num', 800) }));
}

// ---------- 关键帧 ----------
export function toggleStopwatch(o, p) {
  store.commit('开关关键帧', () => {
    const prop = store.prop(o, p);
    if (!prop) return;
    const t = store.frameTime();
    if (hasKeys(prop)) {
      prop.value = cloneVal(store.scene.prop(store.comp, o, p).keys ? interpAt(prop, t) : prop.value);
      delete prop.keys;
    } else setKey(prop, t, prop.value);
  }, 'value');
  store.emit('selection');
}
function interpAt(prop, t) {
  const saved = prop.expr;
  prop.expr = undefined;
  const scene = store.scene;
  scene.clear();
  // 仅取关键帧值
  const keys = prop.keys;
  let v;
  if (keys && keys.length) { v = cloneVal(keys[0].v); for (const k of keys) if (k.t <= t + 1e-6) v = cloneVal(k.v); }
  prop.expr = saved;
  return v;
}
export function addKeyNow(o, p) {
  store.commit('添加关键帧', () => {
    const prop = store.prop(o, p);
    const t = store.frameTime();
    const k = findKey(prop, t);
    if (k) removeKeyById(prop, k.id);
    else {
      const base = hasKeys(prop) ? store.scene.evalProp(store.comp, o, p, { ...prop, expr: undefined }, t, null) : prop.value;
      setKey(prop, t, base);
    }
  }, 'value');
}
export function selectedKeyRecords() {
  const out = [];
  for (const s of store.selectedKeys) {
    const prop = store.prop(s.o, s.p);
    const key = prop && prop.keys && prop.keys.find((k) => k.id === s.id);
    if (key) out.push({ ...s, prop, key });
  }
  return out;
}
// 当前要作用的关键帧：优先选中的关键帧，否则所选图层在当前时刻的关键帧
function targetKeys(animatedPaths) {
  let list = selectedKeyRecords();
  if (!list.length) {
    const t = store.frameTime();
    for (const id of store.selection) {
      for (const it of animatedPaths(id)) {
        const prop = store.prop(id, it.path);
        const k = prop && findKey(prop, t, 0.5 / store.comp.fps);
        if (k) list.push({ o: id, p: it.path, id: k.id, prop, key: k });
      }
    }
  }
  return list;
}
export function easeKeys(mode, animatedPaths) {
  const list = targetKeys(animatedPaths);
  if (!list.length) { toast('请先选择关键帧', 'warn'); return; }
  store.commit({ easy: '缓动', in: '缓入', out: '缓出', linear: '线性插值', hold: '定格插值', bezier: '贝塞尔插值' }[mode] || '插值', () => {
    for (const r of list) {
      const prop = store.prop(r.o, r.p);
      const key = prop.keys.find((k) => k.id === r.id);
      if (key) applyEase(prop, key, mode);
    }
  }, 'value');
  toast(`${list.length} 个关键帧已设置为${{ easy: '缓动', in: '缓入', out: '缓出', linear: '线性', hold: '定格', bezier: '贝塞尔' }[mode]}`);
}
export function setSpatialMode(mode) {
  const list = selectedKeyRecords().filter((r) => r.prop.spatial);
  if (!list.length) { toast('请选择位置关键帧', 'warn'); return; }
  store.commit('空间插值', () => {
    for (const r of list) {
      const prop = store.prop(r.o, r.p);
      const i = prop.keys.findIndex((k) => k.id === r.id);
      const k = prop.keys[i];
      if (mode === 'linear' || mode === 'auto') { k.sm = mode; k.si = [0, 0, 0]; k.so = [0, 0, 0]; }
      else {
        const a = prop.keys[i - 1]?.v || k.v, b = prop.keys[i + 1]?.v || k.v;
        const tan = [0, 1, 2].map((d) => ((b[d] || 0) - (a[d] || 0)) / 6);
        if (k.sm !== 'corner' && k.sm !== 'smooth') { k.si = tan.map((v) => -v); k.so = tan; }
        k.sm = mode;
      }
    }
  }, 'value');
}
export function deleteKeys() {
  const list = store.selectedKeys.slice();
  if (!list.length) return false;
  store.commit('删除关键帧', () => {
    for (const s of list) { const prop = store.prop(s.o, s.p); if (prop) removeKeyById(prop, s.id); }
  }, 'value');
  store.selectedKeys = [];
  store.emit('selection');
  return true;
}
let keyClip = null;
export function copyKeys() {
  const list = selectedKeyRecords();
  if (!list.length) return false;
  const t0 = Math.min(...list.map((r) => r.key.t));
  keyClip = list.map((r) => ({ o: r.o, p: r.p, dt: r.key.t - t0, key: JSON.parse(JSON.stringify(r.key)), kind: r.prop.k }));
  toast(`已复制 ${list.length} 个关键帧`);
  return true;
}
export function pasteKeys() {
  if (!keyClip) return false;
  const t = store.frameTime();
  const targets = store.selection.length ? store.selection : [...new Set(keyClip.map((k) => k.o))];
  const added = [];
  const single = new Set(keyClip.map((k) => k.o)).size === 1;
  store.commit('粘贴关键帧', () => {
    for (const item of keyClip) {
      const owners = single ? targets : [item.o];
      for (const o of owners) {
        const prop = store.prop(o, item.p);
        if (!prop || prop.k !== item.kind) continue;
        const copy = JSON.parse(JSON.stringify(item.key));
        copy.id = newKeyId();
        copy.t = Math.round((t + item.dt) * store.comp.fps) / store.comp.fps;
        if (!prop.keys) prop.keys = [];
        prop.keys = prop.keys.filter((k) => Math.abs(k.t - copy.t) > 1e-4);
        prop.keys.push(copy);
        sortKeys(prop);
        added.push({ o, p: item.p, id: copy.id });
      }
    }
  }, 'value');
  store.selectedKeys = added;
  store.emit('selection');
  return added.length > 0;
}
export function jumpKey(dir, animatedPaths) {
  const comp = C();
  const t = store.time;
  const times = new Set([comp.workStart, comp.workEnd - 1 / comp.fps]);
  const layers = store.selection.length ? store.selectedLayers() : comp.layers;
  for (const l of layers) {
    for (const it of animatedPaths(l.id)) {
      const p = store.prop(l.id, it.path);
      for (const k of p?.keys || []) times.add(k.t);
    }
    if (store.selection.length) { times.add(l.inPoint); times.add(l.outPoint - 1 / comp.fps); }
  }
  const sorted = [...times].sort((a, b) => a - b);
  const next = dir > 0 ? sorted.find((x) => x > t + 1e-4) : sorted.reverse().find((x) => x < t - 1e-4);
  if (next !== undefined) store.setTime(next);
}

// ---------- 时间范围 ----------
export function shiftLayerKeys(layer, dt) {
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (isProp(o)) { if (o.keys) for (const k of o.keys) k.t += dt; return; }
    for (const key in o) if (typeof o[key] === 'object') walk(o[key]);
  };
  walk(layer);
  if (layer.particles) for (const e of layer.particles.emitters) { e.startTime += dt; if (e.endTime != null) e.endTime += dt; for (const b of e.bursts) b.t += dt; }
}
export function trimLayers(edge) {
  const t = store.frameTime();
  store.commit('裁剪图层', () => {
    for (const l of store.selectedLayers()) {
      if (edge === 'in') l.inPoint = Math.min(t, l.outPoint - 1 / C().fps);
      else l.outPoint = Math.max(t + 1 / C().fps, l.inPoint + 1 / C().fps);
    }
  });
}
export function moveLayersToTime(edge) {
  const t = store.frameTime();
  store.commit('移动图层到当前时间', () => {
    for (const l of store.selectedLayers()) {
      const dt = edge === 'in' ? t - l.inPoint : t + 1 / C().fps - l.outPoint;
      l.inPoint += dt; l.outPoint += dt; l.startTime += dt;
      shiftLayerKeys(l, dt);
    }
  });
}
export function splitLayer() {
  const t = store.frameTime();
  const added = [];
  store.commit('拆分图层', () => {
    const comp = C();
    for (const l of store.selectedLayers()) {
      if (t <= l.inPoint || t >= l.outPoint) continue;
      const c = JSON.parse(JSON.stringify(l));
      c.id = uid(store.project, 'L');
      c.inPoint = t; l.outPoint = t;
      comp.layers.splice(comp.layers.indexOf(l), 0, c);
      added.push(c.id);
    }
  });
  if (added.length) { store.selection = added; store.emit('selection'); }
}

// ---------- 合成 ----------
export function createComp(opts) {
  const comp = store.commit('新建合成', (p) => addComp(p, opts));
  store.openComp(comp.id);
  return comp;
}
export function deleteComp(id) {
  if (store.project.compOrder.length <= 1) { toast('至少保留一个合成', 'warn'); return; }
  const used = Object.values(store.project.comps).some((c) => c.layers.some((l) => l.precomp && l.precomp.compId === id));
  if (used) { toast('该合成仍被预合成图层引用，请先删除引用', 'warn'); return; }
  store.commit('删除合成', (p) => {
    delete p.comps[id];
    p.compOrder = p.compOrder.filter((x) => x !== id);
    if (p.activeComp === id) p.activeComp = p.compOrder[0];
  });
  if (!store.project.comps[store.compId]) store.openComp(store.project.compOrder[0]);
}
export function addNodeToGraph(graph, type, x, y) {
  return store.commit('添加节点', () => {
    const node = createNode(store.project, type, x, y);
    graph.nodes[node.id] = node;
    return node;
  });
}
// 转换文字图层为形状图层（字形轮廓可参与形变）
export async function textToShape(layerId, textContoursFn) {
  const l = store.layer(layerId);
  if (!l || l.type !== 'text') { toast('请选择文字图层', 'warn'); return; }
  const contours = textContoursFn(l);
  if (!contours.length) { toast('字形尚未载入或文字为空', 'warn'); return; }
  done(store.commit('从文字创建形状', () => {
    const s = makeLayer('shape', { name: `${l.name} 轮廓` });
    const item = newShapeItem(store.project, 'path', { path: contours.map((c) => ({ v: c.pts.map((p) => p.slice()), i: c.pts.map(() => [0, 0]), o: c.pts.map(() => [0, 0]), c: true })) });
    item.name = '字形';
    s.shape.items.push(item);
    s.shape.fill.color.value = l.text.fill.value.slice();
    s.transform = JSON.parse(JSON.stringify(l.transform));
    s.threeD = l.threeD;
    s.parent = l.parent; s.parentOffset = l.parentOffset;
    l.visible = false;
    return insertLayer(s);
  }));
}
export { polygonPath, starPath, fovFromZoom, newShapeItem };
