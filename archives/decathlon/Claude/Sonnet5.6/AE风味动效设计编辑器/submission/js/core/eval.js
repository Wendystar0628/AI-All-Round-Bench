// 统一求值：关键帧 → 表达式 → 父子变换 / 时间重映射
import { isProp, hasKeys, interpKeys, cloneVal } from './anim.js';
import { runExpr, coerceResult, CycleError, ExprError } from './expr.js';
import { m4ident, m4mul, m4translate, m4scale, m4rotX, m4rotY, m4rotZ, DEG, m4point } from './math.js';

export function walk(obj, path) {
  const segs = path.split('.');
  let cur = obj;
  for (const s of segs) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur)) {
      const found = cur.find((x) => x && x.id === s);
      cur = found !== undefined ? found : cur[Number(s)];
    } else cur = cur[s];
  }
  return cur;
}
export function findNode(graph, id) {
  if (!graph) return null;
  if (graph.nodes[id]) return graph.nodes[id];
  for (const n of Object.values(graph.nodes)) if (n.subgraph) { const f = findNode(n.subgraph, id); if (f) return f; }
  return null;
}

export class Scene {
  constructor(project) {
    this.project = project;
    this.cache = new Map();
    this.errors = new Map();
    this.stack = [];
    this.nodeOutput = null;
  }
  setProject(p) { this.project = p; this.clear(); this.errors.clear(); }
  clear() { this.cache.clear(); this.stack.length = 0; }
  comp(id) { return this.project.comps[id]; }
  owner(comp, ownerId) {
    if (ownerId === 'comp') return comp;
    return comp.layers.find((l) => l.id === ownerId) || findNode(comp.graph, ownerId);
  }
  prop(comp, ownerId, path) {
    const o = this.owner(comp, ownerId);
    const p = o && walk(o, path);
    return isProp(p) ? p : null;
  }
  value(comp, ownerId, path, t) {
    const key = `${comp.id}|${ownerId}|${path}|${t}`;
    const hit = this.cache.get(key);
    if (hit !== undefined) return hit;
    const owner = this.owner(comp, ownerId);
    const prop = owner && walk(owner, path);
    if (!isProp(prop)) return undefined;
    return this.evalProp(comp, ownerId, path, prop, t, key);
  }
  evalProp(comp, ownerId, path, prop, t, cacheKey) {
    const base = hasKeys(prop) ? interpKeys(prop, t) : prop.value;
    if (!prop.expr || prop.exprOn === false) {
      if (cacheKey) this.remember(cacheKey, base);
      return base;
    }
    const key = `${comp.id}|${ownerId}|${path}`;
    if (this.stack.includes(key)) throw new CycleError(key);
    const depth = this.stack.length;
    this.stack.push(key);
    try {
      if (depth > 60) throw new ExprError('表达式引用层级过深');
      const owner = this.owner(comp, ownerId);
      const layer = owner && owner.transform ? owner : null;
      const result = runExpr(prop.expr, { scene: this, comp, layer, owner: ownerId, path, t, base, prop, key });
      const val = coerceResult(prop.k, result, base);
      this.errors.delete(key);
      if (cacheKey) this.remember(cacheKey, val);
      return val;
    } catch (e) {
      if (e instanceof CycleError) {
        const names = this.stack.slice(this.stack.indexOf(e.key)).map((k) => this.describe(k));
        this.errors.set(key, `循环引用：${names.join(' → ')} → ${this.describe(e.key)}。已退回关键帧值`);
        if (this.stack.indexOf(e.key) < depth) throw e;
        return base;
      }
      this.errors.set(key, `${e instanceof ExprError ? e.message : '执行错误：' + e.message}（已退回关键帧值）`);
      return base;
    } finally {
      this.stack.length = depth;
    }
  }
  describe(key) {
    const [c, o, p] = key.split('|');
    const comp = this.project.comps[c];
    const owner = comp && this.owner(comp, o);
    return `${owner ? owner.name : o}.${p.replace('transform.', '')}`;
  }
  remember(key, v) {
    if (this.cache.size > 60000) this.cache.clear();
    this.cache.set(key, v);
  }
  errorOf(compId, ownerId, path) { return this.errors.get(`${compId}|${ownerId}|${path}`) || null; }

  // ---------- 变换 ----------
  v(comp, layer, path, t) { return this.value(comp, layer.id, path, t); }
  localMatrix(comp, layer, t) {
    const id = layer.id;
    const pos = this.value(comp, id, 'transform.position', t);
    if (layer.type === 'camera' || layer.type === 'light') return m4translate(pos[0], pos[1], pos[2] || 0);
    const anc = this.value(comp, id, 'transform.anchorPoint', t);
    const sc = this.value(comp, id, 'transform.scale', t);
    const rz = this.value(comp, id, 'transform.rotation', t);
    const is3 = layer.threeD;
    let m = m4translate(pos[0], pos[1], is3 ? pos[2] || 0 : 0);
    if (rz) m = m4mul(m, m4rotZ(rz * DEG));
    if (is3) {
      const ry = this.value(comp, id, 'transform.yRotation', t);
      const rx = this.value(comp, id, 'transform.xRotation', t);
      if (ry) m = m4mul(m, m4rotY(ry * DEG));
      if (rx) m = m4mul(m, m4rotX(rx * DEG));
    }
    const sz = is3 ? (sc[2] ?? 100) / 100 : 1;
    m = m4mul(m, m4scale(sc[0] / 100, sc[1] / 100, sz));
    return m4mul(m, m4translate(-anc[0], -anc[1], is3 ? -(anc[2] || 0) : 0));
  }
  // 父级链矩阵；parentOffset 保存设置/解除父级时为保持画面所需的补偿
  parentMatrix(comp, layer, t, seen = null) {
    const offset = layer.parentOffset || null;
    const p = layer.parent ? comp.layers.find((l) => l.id === layer.parent) : null;
    if (!p) return offset ? offset.slice() : m4ident();
    seen = seen || new Set([layer.id]);
    if (seen.has(p.id)) return m4ident();
    seen.add(p.id);
    const m = this.world(comp, p, t, seen);
    return offset ? m4mul(m, offset) : m;
  }
  world(comp, layer, t, seen = null) {
    const local = this.localMatrix(comp, layer, t);
    if (!layer.parent && !layer.parentOffset) return local;
    return m4mul(this.parentMatrix(comp, layer, t, seen), local);
  }
  opacity(comp, layer, t) { return Math.max(0, Math.min(100, this.value(comp, layer.id, 'transform.opacity', t))) / 100; }
  active(layer, t) { return t >= layer.inPoint - 1e-6 && t < layer.outPoint - 1e-6; }
  innerTime(comp, layer, t) {
    const pc = layer.precomp;
    if (pc.timeRemapOn) return this.value(comp, layer.id, 'precomp.timeRemap', t);
    return (t - layer.startTime) * (100 / (pc.stretch || 100));
  }
  pointWorld(comp, layer, p, t) { return m4point(this.world(comp, layer, t), p); }
  // 摄像机状态（含父级）
  cameraState(comp, t, layer) {
    const cam = layer;
    const pm = this.parentMatrix(comp, cam, t);
    const pos = m4point(pm, this.value(comp, cam.id, 'transform.position', t));
    const poi = m4point(pm, this.value(comp, cam.id, 'camera.pointOfInterest', t));
    return {
      pos, poi,
      roll: this.value(comp, cam.id, 'transform.rotation', t) * DEG,
      fov: this.value(comp, cam.id, 'camera.fov', t),
      focus: this.value(comp, cam.id, 'camera.focusDistance', t),
      aperture: cam.camera.dofOn ? this.value(comp, cam.id, 'camera.aperture', t) : 0,
    };
  }
  activeCamera(comp, t) {
    return comp.layers.find((l) => l.type === 'camera' && l.visible && this.active(l, t)) || null;
  }
  snapshotValue(v) { return cloneVal(v); }
}
