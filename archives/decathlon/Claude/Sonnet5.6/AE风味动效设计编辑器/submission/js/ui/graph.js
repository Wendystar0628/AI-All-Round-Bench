// 曲线视图：值曲线 / 速度曲线，直接拖动关键帧与缓动手柄；表达式显示最终结果
import { store } from '../core/store.js';
import { interpKeys, hasKeys, sortKeys, spatialSegment } from '../core/anim.js';
import { animatedItems, labelFor } from './props.js';
import { toast } from './dom.js';

const DIM_COLORS = ['#ff6a5e', '#62d97a', '#5ba8ff'];
const SCALAR_COLORS = ['#ff7a2b', '#4fb3bf', '#e6c15a', '#d678b8', '#9d8cff', '#7fd8a0'];

export class GraphView {
  constructor(tl) {
    this.tl = tl;
    this.mode = 'value';
    this.hits = [];
    this.range = null;
    this.frozen = null;
  }
  // 要显示的属性：优先点选的属性，否则所选图层的动画属性
  entries() {
    const comp = store.comp;
    let list = store.focusProps.filter((f) => store.prop(f.o, f.p)).map((f) => ({ o: f.o, p: f.p }));
    if (!list.length) {
      for (const id of store.selection) {
        const L = store.layer(id);
        if (!L) continue;
        for (const it of animatedItems(comp, L)) list.push({ o: id, p: it.path });
      }
    }
    let ci = 0;
    return list.slice(0, 6).map((e) => {
      const prop = store.prop(e.o, e.p);
      const L = store.layer(e.o);
      const sample = hasKeys(prop) ? prop.keys[0].v : prop.value;
      let dims = 1;
      if (Array.isArray(sample) && prop.k !== 'path') {
        dims = sample.length;
        if (dims === 3 && L && !L.threeD && /transform\.(position|scale|anchorPoint)$/.test(e.p) && !['camera', 'light'].includes(L.type)) dims = 2;
      }
      const spatial = !!prop.spatial;
      const colors = dims === 1 ? [SCALAR_COLORS[ci++ % SCALAR_COLORS.length]] : DIM_COLORS;
      return { ...e, prop, dims, spatial, colors, label: labelFor(comp, e.o, e.p), isPath: prop.k === 'path', stepped: ['str', 'bool', 'enum'].includes(prop.k) };
    }).filter((e) => !e.stepped);
  }
  // 当前模式下的曲线条数：速度曲线里空间属性合成一条“沿路径速度”
  curveCount(e) { return e.isPath ? 1 : this.mode === 'speed' && e.spatial ? 1 : e.dims; }
  keyValue(e, t, d) {
    const p = e.prop;
    if (e.isPath) return pathProgress(p, t);
    const v = hasKeys(p) ? interpKeys(p, t) : p.value;
    return Array.isArray(v) ? v[d] ?? 0 : v;
  }
  finalValue(e, t, d) {
    const v = store.scene.value(store.comp, e.o, e.p, t);
    if (e.isPath) return pathProgress(e.prop, t);
    return Array.isArray(v) ? v[d] ?? 0 : v;
  }
  sample(e, t, d, final) {
    const fn = (tt, dd) => (final ? this.finalValue(e, tt, dd) : this.keyValue(e, tt, dd));
    if (this.mode === 'value') return fn(t, d);
    const h = 0.0004;
    if (e.spatial && !e.isPath) {
      let s = 0;
      for (let k = 0; k < e.dims; k++) { const dv = (fn(t + h, k) - fn(t - h, k)) / (2 * h); s += dv * dv; }
      return Math.sqrt(s);
    }
    return (fn(t + h, d) - fn(t - h, d)) / (2 * h);
  }
  // 关键帧某一侧在当前曲线上的速度
  sideSpeed(e, i, side, d) {
    const keys = e.prop.keys, k = keys[i];
    const other = side === 'out' ? keys[i + 1] : keys[i - 1];
    if (!other) return null;
    const [a, b] = side === 'out' ? [k, other] : [other, k];
    if (a.out === 'hold') return 0;
    const dt = b.t - a.t;
    let avg;
    if (e.isPath) avg = 1 / dt;
    else if (e.spatial) avg = spatialSegment(keys, side === 'out' ? i : i - 1).length / dt;
    else avg = (dimv(b.v, d) - dimv(a.v, d)) / dt;
    const type = side === 'out' ? k.out : k.in;
    if (type !== 'bezier') return avg;
    const es = side === 'out' ? k.eo : k.ei;
    return Array.isArray(es.s) ? es.s[d] ?? 0 : es.s ?? 0;
  }
  yOf(v) { const r = this.range; return r.top + ((r.max - v) / (r.max - r.min || 1)) * r.h; }
  vOf(y) { const r = this.range; return r.max - ((y - r.top) / r.h) * (r.max - r.min); }

  draw(c, W, H) {
    const tl = this.tl;
    this.hits = [];
    const list = this.entries();
    this.list = list;
    const top = 40, bottom = 14;
    c.fillStyle = '#17171b'; c.fillRect(0, 24, W, H - 24);
    if (!list.length) {
      c.fillStyle = '#8b8781'; c.font = '12px "Noto Sans SC UI", sans-serif';
      c.fillText('选中带关键帧的图层，或在时间轴中点击属性名称，即可在这里编辑曲线', 24, 70);
      return;
    }
    const x0 = 0, x1 = W;
    const step = 2;
    const curves = [];
    let min = Infinity, max = -Infinity;
    for (const e of list) {
      const exprOn = e.prop.expr && e.prop.exprOn !== false;
      for (let d = 0; d < this.curveCount(e); d++) {
        const base = [], final = [];
        for (let x = x0; x <= x1; x += step) {
          const t = tl.xToTime(x);
          if (t < 0 || t > store.comp.duration) { base.push(null); final.push(null); continue; }
          const v = this.sample(e, t, d, false);
          base.push([x, v]);
          min = Math.min(min, v); max = Math.max(max, v);
          if (exprOn) { const f = this.sample(e, t, d, true); final.push([x, f]); min = Math.min(min, f); max = Math.max(max, f); }
        }
        curves.push({ e, d, base, final: exprOn ? final : null, color: e.colors[e.spatial && this.mode === 'speed' ? 0 : d % e.colors.length] });
      }
      // 手柄端点纳入范围
      if (hasKeys(e.prop) && this.mode === 'value' && !e.isPath) for (const k of e.prop.keys) for (let d = 0; d < e.dims; d++) { min = Math.min(min, dimv(k.v, d)); max = Math.max(max, dimv(k.v, d)); }
    }
    if (!isFinite(min)) { min = 0; max = 1; }
    if (this.mode === 'speed') { min = Math.min(min, 0); max = Math.max(max, 0); }
    if (max - min < 1e-3) { min -= 1; max += 1; }
    const pad = (max - min) * 0.1;
    this.range = this.frozen || { min: min - pad, max: max + pad, top, h: H - top - bottom };
    this.range.top = top; this.range.h = H - top - bottom;

    // 网格
    const span = this.range.max - this.range.min;
    const stepV = niceStep(span / Math.max(2, (H - top) / 46));
    c.lineWidth = 1; c.font = '10px sans-serif';
    for (let v = Math.ceil(this.range.min / stepV) * stepV; v <= this.range.max; v += stepV) {
      const y = Math.round(this.yOf(v)) + 0.5;
      c.strokeStyle = Math.abs(v) < stepV / 2 ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.06)';
      c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
      c.fillStyle = '#76726c'; c.fillText(trimNum(v), 4, y - 3);
    }
    // 曲线
    for (const cv of curves) {
      const line = (pts, color, width, dash) => {
        c.strokeStyle = color; c.lineWidth = width; c.setLineDash(dash || []);
        c.beginPath();
        let started = false;
        for (const p of pts) {
          if (!p) { started = false; continue; }
          const y = this.yOf(p[1]);
          if (!started) { c.moveTo(p[0], y); started = true; } else c.lineTo(p[0], y);
        }
        c.stroke(); c.setLineDash([]);
      };
      if (cv.final) { line(cv.base, cv.color + '66', 1, [4, 4]); line(cv.final, cv.color, 1.8); }
      else line(cv.base, cv.color, 1.6);
    }
    // 关键帧与手柄
    const selected = new Set(store.selectedKeys.map((k) => `${k.o}|${k.p}|${k.id}`));
    for (const e of list) {
      if (!hasKeys(e.prop)) continue;
      const keys = e.prop.keys;
      const showAll = keys.length <= 6 && list.length <= 3;
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const x = tl.timeToX(k.t);
        if (x < -80 || x > W + 80) continue;
        const sel = selected.has(`${e.o}|${e.p}|${k.id}`);
        for (let d = 0; d < this.curveCount(e); d++) {
          const color = e.colors[e.spatial && this.mode === 'speed' ? 0 : d % e.colors.length];
          const points = [];
          if (this.mode === 'value') {
            const y = this.yOf(e.isPath ? i : dimv(k.v, d));
            points.push([x, y, null]);
          } else {
            const so = this.sideSpeed(e, i, 'out', d), si = this.sideSpeed(e, i, 'in', d);
            if (si !== null) points.push([x, this.yOf(si), 'in']);
            if (so !== null) points.push([x, this.yOf(so), 'out']);
          }
          // 手柄
          if (sel || showAll) {
            for (const side of ['in', 'out']) {
              const j = side === 'out' ? i + 1 : i - 1;
              if (!keys[j]) continue;
              if ((side === 'out' ? k.out : k.in) === 'hold') continue;
              if (side === 'in' && keys[j].out === 'hold') continue;
              if (this.mode === 'value' && (e.spatial || e.isPath)) continue;
              const dt = Math.abs(keys[j].t - k.t);
              const bez = (side === 'out' ? k.out : k.in) === 'bezier';
              const f = bez ? (side === 'out' ? k.eo : k.ei).f : 1 / 3;
              const s = this.sideSpeed(e, i, side, d);
              const sign = side === 'out' ? 1 : -1;
              const hx = tl.timeToX(k.t + sign * f * dt);
              let hy, py;
              if (this.mode === 'value') { py = this.yOf(dimv(k.v, d)); hy = this.yOf(dimv(k.v, d) + sign * s * f * dt); }
              else { py = this.yOf(s); hy = py; }
              c.strokeStyle = bez ? 'rgba(255,214,90,0.9)' : 'rgba(255,214,90,0.4)'; c.lineWidth = 1;
              c.beginPath(); c.moveTo(x, py); c.lineTo(hx, hy); c.stroke();
              c.fillStyle = bez ? '#ffd65a' : '#17171b';
              c.beginPath(); c.arc(hx, hy, 4, 0, 7); c.fill(); c.stroke();
              this.hits.push({ x: hx, y: hy, r: 8, type: 'handle', e, id: k.id, d, side });
            }
          }
          for (const [px, py, side] of points) {
            c.fillStyle = sel ? '#fff' : color; c.strokeStyle = '#000';
            c.fillRect(px - 4, py - 4, 8, 8); c.strokeRect(px - 4.5, py - 4.5, 9, 9);
            this.hits.push({ x: px, y: py, r: 7, type: 'key', e, id: k.id, d, side });
          }
        }
      }
    }
    // 图例与错误
    let lx = 52;
    c.font = '11px "Noto Sans SC UI", sans-serif';
    for (const e of list) {
      const text = `${e.label}${e.prop.expr && e.prop.exprOn !== false ? '（表达式结果：实线；关键帧：虚线）' : ''}`;
      c.fillStyle = e.colors[0]; c.fillRect(lx, 29, 8, 8);
      c.fillStyle = '#c9c5be'; c.fillText(text, lx + 12, 37);
      lx += c.measureText(text).width + 34;
    }
    const err = list.map((e) => store.scene.errorOf(store.compId, e.o, e.p)).find(Boolean);
    if (err) { c.fillStyle = '#ff8a80'; c.fillText(err, 52, 52); }
  }
  hitAt(x, y) {
    let best = null, bd = 1e9;
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      const d = Math.hypot(h.x - x, h.y - y);
      if (d <= h.r && (d < bd - 0.5 || (h.type === 'handle' && best?.type !== 'handle' && d <= bd))) { best = h; bd = d; }
    }
    return best;
  }
  down(p) {
    const hit = this.hitAt(p.x, p.y);
    const tl = this.tl;
    if (!hit) {
      // 框选关键帧
      const start = [p.x, p.y];
      const drag = {
        box: null,
        move: (q) => { drag.box = [start, [q.x, q.y]]; },
        up: (q) => {
          if (!drag.box) { if (!p.shift) { store.selectedKeys = []; store.emit('selection'); } return; }
          const [a, b] = [start, [q.x, q.y]];
          const inside = this.hits.filter((h) => h.type === 'key' && h.x >= Math.min(a[0], b[0]) && h.x <= Math.max(a[0], b[0]) && h.y >= Math.min(a[1], b[1]) && h.y <= Math.max(a[1], b[1]));
          const keys = p.shift ? store.selectedKeys.slice() : [];
          for (const h of inside) if (!keys.some((k) => k.id === h.id && k.p === h.e.p)) keys.push({ o: h.e.o, p: h.e.p, id: h.id });
          store.selectedKeys = keys;
          store.emit('selection');
        },
      };
      return drag;
    }
    const { e } = hit;
    const ref = { o: e.o, p: e.p, id: hit.id };
    const has = store.selectedKeys.some((k) => k.id === ref.id && k.p === ref.p && k.o === ref.o);
    if (!has) { store.selectedKeys = p.shift ? [...store.selectedKeys, ref] : [ref]; store.emit('selection'); }
    const fps = store.comp.fps;
    let started = false;
    const begin = (label) => { if (!started) { started = true; store.begin(label); this.frozen = { ...this.range }; } };
    const end = () => {
      this.frozen = null;
      if (started) store.end();
    };
    if (hit.type === 'key') {
      const sel = store.selectedKeys.map((s) => {
        const prop = store.prop(s.o, s.p);
        const k = prop?.keys?.find((x) => x.id === s.id);
        return k && { s, t: k.t, v: Array.isArray(k.v) && prop.k !== 'path' ? k.v.slice() : k.v, eo: { ...k.eo }, ei: { ...k.ei } };
      }).filter(Boolean);
      const v0 = this.vOf(p.y), t0 = tl.xToTime(p.x);
      return {
        move: (q) => {
          if (!started && Math.hypot(q.x - p.x, q.y - p.y) < 3) return;
          begin('编辑曲线关键帧');
          let dt = Math.round((tl.xToTime(q.x) - t0) * fps) / fps;
          let dv = this.vOf(q.y) - v0;
          if (q.shift) { if (Math.abs(q.x - p.x) > Math.abs(q.y - p.y)) dv = 0; else dt = 0; }
          dt = Math.max(dt, -Math.min(...sel.map((r) => r.t)));
          const touched = new Set();
          for (const r of sel) {
            const prop = store.prop(r.s.o, r.s.p);
            const k = prop.keys.find((x) => x.id === r.s.id);
            k.t = r.t + dt;
            const isTarget = r.s.p === e.p && r.s.o === e.o;
            if (this.mode === 'value' && isTarget && !e.isPath && typeof dv === 'number') {
              if (Array.isArray(r.v)) { const nv = r.v.slice(); nv[hit.d] = round2(r.v[hit.d] + dv); k.v = nv; }
              else if (typeof r.v === 'number') k.v = round2(r.v + dv);
            }
            if (this.mode === 'speed' && isTarget && r.s.id === hit.id) {
              const sp = this.vOf(q.y);
              for (const side of ['ei', 'eo']) {
                const type = side === 'ei' ? 'in' : 'out';
                k[type] = 'bezier';
                k[side] = { s: setDim((side === 'ei' ? r.ei : r.eo).s, hit.d, e.spatial ? Math.max(0, sp) : sp, e), f: (side === 'ei' ? r.ei : r.eo).f ?? 0.333 };
              }
            }
            touched.add(prop);
          }
          touched.forEach(sortKeys);
          store.touch('value');
        },
        up: () => {
          if (started) for (const r of sel) { const prop = store.prop(r.s.o, r.s.p); dedupe(prop, sel.map((x) => x.s.id)); }
          end();
        },
      };
    }
    // 手柄
    return {
      move: (q) => {
        begin('调整缓动手柄');
        const prop = store.prop(e.o, e.p);
        const i = prop.keys.findIndex((k) => k.id === hit.id);
        const k = prop.keys[i];
        const j = hit.side === 'out' ? i + 1 : i - 1;
        const dt = Math.abs(prop.keys[j].t - k.t);
        const sign = hit.side === 'out' ? 1 : -1;
        const f = Math.max(0.01, Math.min(1, (sign * (tl.xToTime(q.x) - k.t)) / dt));
        const key = hit.side === 'out' ? 'eo' : 'ei';
        const type = hit.side === 'out' ? 'out' : 'in';
        // 从线性转贝塞尔时保留其余分量的原速度
        if (k[type] !== 'bezier') {
          const init = e.spatial || e.isPath || e.dims === 1 ? this.sideSpeed(e, i, hit.side, 0) : Array.from({ length: Array.isArray(k.v) ? k.v.length : 1 }, (_, d) => this.sideSpeed(e, i, hit.side, d) ?? 0);
          k[type] = 'bezier';
          k[key] = { s: init, f: 0.333 };
        }
        let s;
        if (this.mode === 'value') s = (this.vOf(q.y) - dimv(k.v, hit.d)) / (sign * f * dt);
        else s = e.spatial ? Math.max(0, this.vOf(q.y)) : this.vOf(q.y);
        k[key] = { s: setDim(k[key].s, hit.d, round2(s), e), f: Math.round(f * 1000) / 1000 };
        // 同速平滑：未按 Alt 时另一侧贝塞尔手柄跟随速度
        const oKey = hit.side === 'out' ? 'ei' : 'eo', oType = hit.side === 'out' ? 'in' : 'out';
        if (!q.alt && k[oType] === 'bezier') k[oKey] = { s: Array.isArray(k[key].s) ? k[key].s.slice() : k[key].s, f: k[oKey].f };
        store.touch('value');
      },
      up: end,
    };
  }
  toggleMode(m) { this.mode = m; this.range = null; this.frozen = null; this.tl.draw(); if (m === 'speed' && this.entries().some((e) => e.spatial)) toast('位置的速度曲线表示沿路径的实际速度'); }
}

const dimv = (v, d) => (Array.isArray(v) ? v[d] ?? 0 : v);
const round2 = (v) => Math.round(v * 1000) / 1000;
function setDim(s, d, val, e) {
  if (e.spatial || e.isPath || e.dims === 1) return val;
  const arr = Array.isArray(s) ? s.slice() : new Array(3).fill(s || 0);
  arr[d] = val;
  return arr;
}
function pathProgress(prop, t) {
  if (!hasKeys(prop)) return 0;
  const keys = prop.keys;
  if (t <= keys[0].t) return 0;
  if (t >= keys[keys.length - 1].t) return keys.length - 1;
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1].t <= t) i++;
  const a = keys[i], b = keys[i + 1];
  if (a.out === 'hold') return i;
  const fake = { k: 'num', value: 0, keys: [{ ...a, v: 0 }, { ...b, v: 1 }] };
  return i + interpKeys(fake, t);
}
function dedupe(prop, keepIds) {
  if (!prop.keys) return;
  const keep = new Set(keepIds);
  prop.keys = prop.keys.filter((k) => keep.has(k.id) || !prop.keys.some((o) => o !== k && keep.has(o.id) && Math.abs(o.t - k.t) < 1e-4));
}
function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const n = raw / p;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * p;
}
const trimNum = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 1 ? v.toFixed(1).replace(/\.0$/, '') : v.toFixed(2).replace(/\.?0+$/, ''));
export { dedupe };
