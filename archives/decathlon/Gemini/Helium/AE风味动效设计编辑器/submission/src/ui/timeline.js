// Interactive AE-Style Timeline View
// Supports: layer visibility/lock/3D/MB/rename/reorder/duplicate/delete/expand animated props,
// time ruler & scrubbing, draggable work area brackets, in/out trim bars (slip & edge trim),
// silent audio waveform preview strips, keyframe diamonds with click/box-select/drag/copy-paste/stretch!

import { LAYER_TYPE_COLORS, isAnimProp, resolvePropByPath } from '../model/schema.js';
import { sortKeyframes } from '../anim/keyframes.js';
import { sampleAudioLayerLevel } from '../audio/synth.js';
import { invalidateParticleCache } from '../sim/particles.js';
import { clamp } from '../core/math.js';

const PROP_LABELS = {
  'transform.anchor': '锚点',
  'transform.position': '位置',
  'transform.scale': '缩放',
  'transform.rotationX': 'X 旋转',
  'transform.rotationY': 'Y 旋转',
  'transform.rotationZ': 'Z 旋转',
  'transform.opacity': '不透明度',
  'cameraData.target': '目标点',
  'cameraData.fov': '视角 FOV',
  'cameraData.focusDistance': '对焦距离',
  'cameraData.aperture': '光圈',
  'lightData.color': '灯光颜色',
  'lightData.intensity': '强度',
  'lightData.target': '灯光目标',
  'fieldData.strength': '场强度',
  'fieldData.radius': '场半径',
  'fieldData.falloff': '场衰减',
  'fieldData.frequency': '噪波频率',
  'solid3dData.extrude.depth': '挤出厚度',
  'solid3dData.extrude.bevelSize': '倒角尺寸',
  'solid3dData.extrude.bevelThickness': '倒角厚度',
  'solid3dData.material.baseColor': '基础色',
  'solid3dData.material.emissiveColor': '自发光色',
  'solid3dData.material.emissiveIntensity': '发光强度',
  'solid3dData.material.heatAmount': '炽热度',
  'solid3dData.material.roughness': '粗糙度',
  'solid3dData.material.metallic': '金属度',
  'solid3dData.material.opacity': '材质不透明',
  'solid3dData.deform.bend': '弯曲',
  'solid3dData.deform.twist': '扭转',
  'solid3dData.deform.fieldStrength': '场变形强度',
  'solid3dData.deform.dent.center': '凹陷中心',
  'solid3dData.deform.dent.radius': '凹陷半径',
  'solid3dData.deform.dent.depth': '锤击凹陷',
  'solid3dData.deform.dent.ripple': '震动波纹',
  'solid3dData.wireframeOverlay': '线框叠加',
  'precompData.timeRemap.time': '时间重映射',
  'audioData.gain': '音量增益',
};

const LEAF_LABELS = {
  start: '起点', end: '终点', offset: '偏移', softness: '软边',
  copies: '副本数', offsetX: 'X偏移', offsetY: 'Y偏移', rotation: '旋转', scale: '缩放',
  position: '位置', opacity: '不透明度', progress: '形变进度',
  contours: '路径轮廓', path: '蒙版路径', feather: '羽化', expansion: '扩展',
  rate: '速率', speed: '初速度', direction: '方向', life: '寿命',
  width: '宽', height: '高', cornerRadius: '圆角', pos: '位置',
  radius: '半径', threshold: '阈值', intensity: '强度', color: '颜色', colorTint: '色调',
  blur: '模糊', hue: '色相', saturation: '饱和度', lightness: '亮度',
};

function formatPropLabel(prefix) {
  if (PROP_LABELS[prefix]) return PROP_LABELS[prefix];
  const parts = prefix.split('.');
  const leaf = parts[parts.length - 1];
  const idxPart = parts.length >= 2 && /^\d+$/.test(parts[parts.length - 2]) ? Number(parts[parts.length - 2]) + 1 : null;
  const groupKey = parts.length >= 3 ? parts[parts.length - 3] : (parts.length >= 2 ? parts[parts.length - 2] : '');
  const groupNames = { operators: '操作', animators: '动画器', masks: '蒙版', emitters: '发射器', pins: '图钉', items: '轮廓', effects: '效果', morph: '形变', fill: '填充', stroke: '描边' };
  if (LEAF_LABELS[leaf]) {
    const gn = groupNames[groupKey];
    if (gn && idxPart) return `${gn}${idxPart} · ${LEAF_LABELS[leaf]}`;
    if (gn) return `${gn} · ${LEAF_LABELS[leaf]}`;
    return LEAF_LABELS[leaf];
  }
  return parts.slice(-2).join('.');
}

export function collectAnimatedProps(layer) {
  const out = [];
  const walk = (obj, prefix) => {
    if (!obj || typeof obj !== 'object') return;
    if (isAnimProp(obj)) {
      if ((obj.animated && obj.keyframes.length > 0) || obj.expression?.enabled) {
        out.push({ path: prefix, prop: obj, label: formatPropLabel(prefix) });
      }
      return;
    }
    if (Array.isArray(obj)) {
      obj.forEach((it, i) => walk(it, `${prefix}.${i}`));
    } else {
      for (const k of Object.keys(obj)) {
        walk(obj[k], prefix ? `${prefix}.${k}` : k);
      }
    }
  };
  walk(layer, '');
  return out;
}

export class TimelineController {
  constructor(app) {
    this.app = app;
    this.layerRowsEl = document.getElementById('tl-layer-rows');
    this.tracksCol = document.getElementById('tl-tracks-col');
    this.innerEl = document.getElementById('tl-canvas-inner');
    this.ruler = document.getElementById('tl-ruler');
    this.rulerCanvas = document.getElementById('tl-ruler-canvas');
    this.workAreaEl = document.getElementById('tl-workarea');
    this.waStart = document.getElementById('wa-start');
    this.waEnd = document.getElementById('wa-end');
    this.tracksBody = document.getElementById('tl-tracks-body');
    this.bgCanvas = document.getElementById('tl-bg-canvas');
    this.barsLayer = document.getElementById('tl-bars-layer');
    this.playheadEl = document.getElementById('tl-playhead');
    this.selectBoxEl = document.getElementById('tl-kf-select-box');

    this.zoom = 1;
    this.snapEnabled = true;
    this.expandedLayers = new Set();
    this.selectedKfs = new Map(); // kfId -> { layerId, propPath, kf }
    this.clipboardKfs = [];
    this.dragState = null;
    this._pxPerSec = 80;
    this._totalWidth = 1000;

    this._bindEvents();
  }

  _bindEvents() {
    // Sync vertical scroll between layer header column and track area
    this.tracksCol.addEventListener('scroll', () => {
      this.layerRowsEl.scrollTop = this.tracksCol.scrollTop;
    });
    this.layerRowsEl.addEventListener('scroll', () => {
      this.tracksCol.scrollTop = this.layerRowsEl.scrollTop;
    });

    // Ruler scrubbing
    this.ruler.addEventListener('pointerdown', (e) => {
      if (e.target === this.waStart) {
        this.dragState = { kind: 'waStart' };
        this.app.history.beginTransaction(this.app.project, '调整工作区起点');
        return;
      }
      if (e.target === this.waEnd) {
        this.dragState = { kind: 'waEnd' };
        this.app.history.beginTransaction(this.app.project, '调整工作区终点');
        return;
      }
      this.dragState = { kind: 'scrub' };
      this._scrubToClientX(e.clientX);
    });

    // Box select keyframes on empty tracks area
    this.tracksBody.addEventListener('pointerdown', (e) => {
      if (e.target !== this.tracksBody && e.target !== this.barsLayer && !e.target.classList.contains('tl-track-row')) return;
      const rect = this.tracksBody.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      this.dragState = { kind: 'boxSelect', sx, sy, rect };
      if (!e.shiftKey) this.selectedKfs.clear();
      this.selectBoxEl.hidden = false;
      this.selectBoxEl.style.left = `${sx}px`;
      this.selectBoxEl.style.top = `${sy}px`;
      this.selectBoxEl.style.width = '0px';
      this.selectBoxEl.style.height = '0px';
    });

    window.addEventListener('pointermove', (e) => this._onPointerMove(e));
    window.addEventListener('pointerup', () => this._onPointerUp());
  }

  _timeFromClientX(clientX) {
    const comp = this.app.getActiveComp();
    if (!comp) return 0;
    const rect = this.innerEl.getBoundingClientRect();
    const x = clamp(clientX - rect.left, 0, this._totalWidth);
    let t = x / Math.max(1, this._pxPerSec);
    if (this.snapEnabled && comp.fps > 0) {
      const step = 1 / comp.fps;
      t = Math.round(t / step) * step;
    }
    return clamp(t, 0, comp.duration);
  }

  _scrubToClientX(clientX) {
    const t = this._timeFromClientX(clientX);
    this.app.setTime(t);
  }

  _onPointerMove(e) {
    if (!this.dragState) return;
    const comp = this.app.getActiveComp();
    if (!comp) return;
    const ds = this.dragState;
    if (ds.kind === 'scrub') {
      this._scrubToClientX(e.clientX);
    } else if (ds.kind === 'waStart') {
      comp.workStart = clamp(this._timeFromClientX(e.clientX), 0, comp.workEnd - 0.1);
      this.updateWorkArea();
    } else if (ds.kind === 'waEnd') {
      comp.workEnd = clamp(this._timeFromClientX(e.clientX), comp.workStart + 0.1, comp.duration);
      this.updateWorkArea();
    } else if (ds.kind === 'barSlip' || ds.kind === 'barIn' || ds.kind === 'barOut') {
      const dx = e.clientX - ds.startX;
      let dt = dx / Math.max(1, this._pxPerSec);
      if (this.snapEnabled) dt = Math.round(dt * comp.fps) / comp.fps;
      if (ds.kind === 'barSlip') {
        const len = ds.origOut - ds.origIn;
        const ni = clamp(ds.origIn + dt, 0, comp.duration - len);
        ds.layer.inPoint = ni;
        ds.layer.outPoint = ni + len;
        ds.layer.startTime = ds.origStart + (ni - ds.origIn);
      } else if (ds.kind === 'barIn') {
        ds.layer.inPoint = clamp(ds.origIn + dt, 0, ds.layer.outPoint - 0.05);
      } else {
        ds.layer.outPoint = clamp(ds.origOut + dt, ds.layer.inPoint + 0.05, comp.duration);
      }
      this.render();
      this.app.renderNow(false);
    } else if (ds.kind === 'kfDrag') {
      const dx = e.clientX - ds.startX;
      let dt = dx / Math.max(1, this._pxPerSec);
      if (this.snapEnabled) dt = Math.round(dt * comp.fps) / comp.fps;
      for (const item of ds.items) {
        item.kf.time = clamp(item.origT + dt, 0, comp.duration);
      }
      this.render();
      this.app.renderNow(false);
    } else if (ds.kind === 'boxSelect') {
      const rect = this.tracksBody.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const x0 = Math.min(ds.sx, cx), x1 = Math.max(ds.sx, cx);
      const y0 = Math.min(ds.sy, cy), y1 = Math.max(ds.sy, cy);
      this.selectBoxEl.style.left = `${x0}px`;
      this.selectBoxEl.style.top = `${y0}px`;
      this.selectBoxEl.style.width = `${x1 - x0}px`;
      this.selectBoxEl.style.height = `${y1 - y0}px`;
    }
  }

  _onPointerUp() {
    if (!this.dragState) return;
    const ds = this.dragState;
    this.dragState = null;

    if (ds.kind === 'boxSelect') {
      this.selectBoxEl.hidden = true;
      const bx0 = parseFloat(this.selectBoxEl.style.left);
      const by0 = parseFloat(this.selectBoxEl.style.top);
      const bx1 = bx0 + parseFloat(this.selectBoxEl.style.width);
      const by1 = by0 + parseFloat(this.selectBoxEl.style.height);
      const bodyRect = this.tracksBody.getBoundingClientRect();
      this.barsLayer.querySelectorAll('.kf-diamond[data-kf-id]').forEach((el) => {
        const r = el.getBoundingClientRect();
        const kx = r.left + r.width * 0.5 - bodyRect.left;
        const ky = r.top + r.height * 0.5 - bodyRect.top;
        if (kx >= bx0 && kx <= bx1 && ky >= by0 && ky <= by1) {
          const kfId = el.getAttribute('data-kf-id');
          const layerId = el.getAttribute('data-layer-id');
          const propPath = el.getAttribute('data-prop-path');
          const layer = this.app.getActiveComp()?.layers.find((l) => l.id === layerId);
          const p = layer ? resolvePropByPath(layer, propPath) : null;
          const kf = p?.keyframes.find((k) => k.id === kfId);
          if (kf) this.selectedKfs.set(kfId, { layerId, propPath, kf });
        }
      });
      this.render();
      return;
    }

    if (ds.kind === 'kfDrag') {
      // Re-sort affected keyframe arrays
      const seen = new Set();
      for (const item of ds.items) {
        const key = `${item.layerId}:${item.propPath}`;
        if (!seen.has(key)) {
          seen.add(key);
          const l = this.app.getActiveComp()?.layers.find((x) => x.id === item.layerId);
          const p = l ? resolvePropByPath(l, item.propPath) : null;
          if (p) sortKeyframes(p.keyframes);
        }
      }
    }

    if (ds.kind !== 'scrub') {
      if (ds.kind === 'kfDrag' || ds.kind === 'barSlip' || ds.kind === 'barIn' || ds.kind === 'barOut') {
        invalidateParticleCache();
        this.app.compositor.invalidateAllCaches();
      }
      this.app.history.commitTransaction(this.app.project);
      this.app.refreshUndoButtons();
      this.app.refreshCurveEditor();
      this.app.syncInspectorValues();
    }
  }

  render() {
    const comp = this.app.getActiveComp();
    if (!comp) return;
    const availW = Math.max(400, this.tracksCol.clientWidth || 780);
    const dur = Math.max(0.5, comp.duration);
    this._totalWidth = Math.round(availW * this.zoom);
    this._pxPerSec = this._totalWidth / dur;

    this.innerEl.style.width = `${this._totalWidth}px`;
    this._drawRuler(comp);
    this.updateWorkArea();
    this.updatePlayhead();

    // Render layer rows & track rows
    this.layerRowsEl.innerHTML = '';
    this.barsLayer.innerHTML = '';

    comp.layers.forEach((layer, layerIdx) => {
      const isSel = this.app.selectedLayerIds.has(layer.id);
      const isExp = this.expandedLayers.has(layer.id);
      const animProps = collectAnimatedProps(layer);

      // Left header row
      const hRow = document.createElement('div');
      hRow.className = `tl-layer-row${isSel ? ' selected' : ''}${layer.locked ? ' locked' : ''}`;
      hRow.draggable = true;
      hRow.ondragstart = (ev) => ev.dataTransfer.setData('text/plain', layer.id);
      hRow.ondragover = (ev) => ev.preventDefault();
      hRow.ondrop = (ev) => {
        ev.preventDefault();
        const draggedId = ev.dataTransfer.getData('text/plain');
        if (draggedId && draggedId !== layer.id) {
          this.app.reorderLayer(draggedId, layerIdx);
        }
      };

      const expBtn = document.createElement('button');
      expBtn.className = 'tl-expand-btn';
      expBtn.textContent = animProps.length ? (isExp ? '▾' : '▸') : '';
      expBtn.onclick = (e) => {
        e.stopPropagation();
        if (isExp) this.expandedLayers.delete(layer.id);
        else this.expandedLayers.add(layer.id);
        this.render();
      };

      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = LAYER_TYPE_COLORS[layer.type] || '#94a3b8';

      const nameEl = document.createElement('span');
      nameEl.className = 'tl-layer-name';
      nameEl.textContent = layer.name;
      nameEl.ondblclick = (e) => {
        e.stopPropagation();
        const next = prompt('重命名图层：', layer.name);
        if (next && next.trim()) this.app.renameLayer(layer.id, next.trim());
      };

      const mkFlag = (cls, label, active, title, onClick) => {
        const b = document.createElement('button');
        b.className = `tl-flag ${cls}${active ? ' on' : ''}`;
        b.textContent = label;
        b.title = title;
        b.onclick = (e) => { e.stopPropagation(); onClick(); };
        return b;
      };

      hRow.append(
        expBtn, dot, nameEl,
        mkFlag('eye', '目', layer.enabled, '显示/隐藏图层', () => this.app.toggleLayerFlag(layer.id, 'enabled')),
        mkFlag('lock', '锁', layer.locked, '锁定/解锁', () => this.app.toggleLayerFlag(layer.id, 'locked')),
        mkFlag('d3', '3D', layer.is3D, '3D 图层开关', () => this.app.toggleLayerFlag(layer.id, 'is3D')),
        mkFlag('mb', '模', layer.motionBlur, '运动模糊开关', () => this.app.toggleLayerFlag(layer.id, 'motionBlur'))
      );

      hRow.onclick = (e) => {
        if (e.shiftKey) {
          const s = new Set(this.app.selectedLayerIds);
          if (s.has(layer.id)) s.delete(layer.id); else s.add(layer.id);
          this.app.selectLayers([...s]);
        } else {
          this.app.selectLayers([layer.id]);
        }
      };
      this.layerRowsEl.appendChild(hRow);

      // Right track row (in/out bar + summary kf dots + silent audio waveform!)
      const tRow = document.createElement('div');
      tRow.className = 'tl-track-row';
      const xIn = layer.inPoint * this._pxPerSec;
      const barW = Math.max(8, (layer.outPoint - layer.inPoint) * this._pxPerSec);
      const bar = document.createElement('div');
      bar.className = `layer-bar${isSel ? ' selected' : ''}`;
      bar.style.left = `${xIn}px`;
      bar.style.width = `${barW}px`;
      bar.style.background = `${LAYER_TYPE_COLORS[layer.type] || '#64748b'}38`;
      bar.style.borderColor = `${LAYER_TYPE_COLORS[layer.type] || '#64748b'}aa`;

      const leftEdge = document.createElement('div');
      leftEdge.className = 'bar-edge left';
      leftEdge.onpointerdown = (e) => {
        if (layer.locked) return;
        e.stopPropagation();
        this.app.history.beginTransaction(this.app.project, '裁剪入点');
        this.dragState = { kind: 'barIn', layer, startX: e.clientX, origIn: layer.inPoint, origOut: layer.outPoint, origStart: layer.startTime || 0 };
      };
      const rightEdge = document.createElement('div');
      rightEdge.className = 'bar-edge right';
      rightEdge.onpointerdown = (e) => {
        if (layer.locked) return;
        e.stopPropagation();
        this.app.history.beginTransaction(this.app.project, '裁剪出点');
        this.dragState = { kind: 'barOut', layer, startX: e.clientX, origIn: layer.inPoint, origOut: layer.outPoint, origStart: layer.startTime || 0 };
      };
      bar.onpointerdown = (e) => {
        if (layer.locked || e.target === leftEdge || e.target === rightEdge) return;
        e.stopPropagation();
        this.app.selectLayers([layer.id]);
        this.app.history.beginTransaction(this.app.project, '平移图层时间');
        this.dragState = { kind: 'barSlip', layer, startX: e.clientX, origIn: layer.inPoint, origOut: layer.outPoint, origStart: layer.startTime || 0 };
      };

      // Silent Audio Waveform Strip on Audio Layers!
      if (layer.type === 'audio') {
        const wc = document.createElement('canvas');
        wc.className = 'bar-waveform';
        const ww = Math.max(16, Math.min(2000, Math.round(barW)));
        wc.width = ww;
        wc.height = 18;
        const wctx = wc.getContext('2d');
        wctx.fillStyle = '#4ade80';
        const samples = Math.min(ww, 320);
        for (let s = 0; s < samples; s++) {
          const t = layer.inPoint + ((s / samples) * (layer.outPoint - layer.inPoint));
          const lvl = sampleAudioLayerLevel(comp, layer, t);
          if (lvl > 0.01) {
            const hPx = Math.max(1, lvl * 16);
            wctx.fillRect((s / samples) * ww, 9 - hPx * 0.5, Math.max(1.2, ww / samples), hPx);
          }
        }
        bar.appendChild(wc);
      }

      bar.ondblclick = (e) => {
        if (layer.type === 'precomp' && layer.precompData?.compId) {
          e.stopPropagation();
          this.app.setActiveComp(layer.precompData.compId);
          this.app.toast(`已进入预合成：${layer.name}`);
        }
      };
      bar.append(leftEdge, rightEdge);
      tRow.appendChild(bar);

      // Summary keyframes when collapsed
      if (!isExp) {
        const times = new Set();
        for (const ap of animProps) {
          for (const kf of ap.prop.keyframes) times.add(Math.round(kf.time * 100) / 100);
        }
        for (const kt of times) {
          const d = document.createElement('div');
          d.className = 'kf-diamond layer-summary';
          d.style.left = `${kt * this._pxPerSec}px`;
          d.onclick = (e) => { e.stopPropagation(); this.app.setTime(kt); };
          tRow.appendChild(d);
        }
      }
      this.barsLayer.appendChild(tRow);

      // Expanded animated property rows!
      if (isExp) {
        for (const ap of animProps) {
          const ph = document.createElement('div');
          ph.className = 'tl-layer-row prop-subrow';
          ph.textContent = `${ap.label}${ap.prop.expression?.enabled ? ' (fx)' : ''}`;
          ph.onclick = () => {
            this.app.curveEditor.selectProperty(layer.id, ap.path);
            this.app.setBottomTab('curves');
          };
          this.layerRowsEl.appendChild(ph);

          const pt = document.createElement('div');
          pt.className = 'tl-track-row prop-subrow';
          for (const kf of ap.prop.keyframes) {
            const d = document.createElement('div');
            const isKSel = this.selectedKfs.has(kf.id);
            const cls = kf.interpOut === 'hold' ? 'hold' : (kf.interpIn === 'bezier' || kf.interpOut === 'bezier') ? 'bezier' : 'linear';
            d.className = `kf-diamond ${cls}${isKSel ? ' selected' : ''}`;
            d.style.left = `${kf.time * this._pxPerSec}px`;
            d.setAttribute('data-kf-id', kf.id);
            d.setAttribute('data-layer-id', layer.id);
            d.setAttribute('data-prop-path', ap.path);
            d.title = `${ap.label} @ ${kf.time.toFixed(2)}s (${kf.interpIn}/${kf.interpOut})`;
            d.onpointerdown = (e) => {
              e.stopPropagation();
              if (!e.shiftKey && !this.selectedKfs.has(kf.id)) {
                this.selectedKfs.clear();
              }
              this.selectedKfs.set(kf.id, { layerId: layer.id, propPath: ap.path, kf });
              this.app.history.beginTransaction(this.app.project, '移动关键帧');
              this.dragState = {
                kind: 'kfDrag',
                startX: e.clientX,
                items: [...this.selectedKfs.values()].map((it) => ({ ...it, origT: it.kf.time })),
              };
              this.render();
            };
            pt.appendChild(d);
          }
          this.barsLayer.appendChild(pt);
        }
      }
    });

    this._drawBgGrid(comp);
  }

  _drawRuler(comp) {
    const w = this._totalWidth;
    const h = 28;
    const c = this.rulerCanvas;
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#171b23';
    ctx.fillRect(0, 0, w, h);

    const stepSec = this._pxPerSec >= 160 ? 0.5 : this._pxPerSec >= 65 ? 1 : 2;
    const subDiv = stepSec >= 2 ? 4 : 5;
    ctx.strokeStyle = '#334155';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px Consolas, monospace';

    for (let t = 0; t <= comp.duration + 0.001; t += stepSec / subDiv) {
      const x = Math.round(t * this._pxPerSec) + 0.5;
      const isMajor = Math.abs(Math.round(t / stepSec) * stepSec - t) < 0.01;
      ctx.beginPath();
      ctx.moveTo(x, isMajor ? 5 : 14);
      ctx.lineTo(x, 22);
      ctx.stroke();
      if (isMajor) {
        ctx.fillText(`${t.toFixed(stepSec < 1 ? 1 : 0)}s`, x + 3, 13);
      }
    }
  }

  _drawBgGrid(comp) {
    const w = this._totalWidth;
    const h = Math.max(180, this.barsLayer.scrollHeight || 180);
    this.bgCanvas.width = w;
    this.bgCanvas.height = h;
    const ctx = this.bgCanvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148,163,184,0.06)';
    const stepSec = this._pxPerSec >= 160 ? 0.5 : this._pxPerSec >= 65 ? 1 : 2;
    for (let t = 0; t <= comp.duration; t += stepSec) {
      const x = Math.round(t * this._pxPerSec) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  }

  updateWorkArea() {
    const comp = this.app.getActiveComp();
    if (!comp) return;
    const s = (comp.workStart ?? 0) * this._pxPerSec;
    const e = (comp.workEnd ?? comp.duration) * this._pxPerSec;
    this.workAreaEl.style.left = `${s}px`;
    this.workAreaEl.style.width = `${Math.max(4, e - s)}px`;
  }

  updatePlayhead() {
    const t = this.app.currentTime;
    const x = t * this._pxPerSec;
    this.playheadEl.style.left = `${x}px`;
  }

  applyInterpToSelected(mode) {
    const comp = this.app.getActiveComp();
    if (!comp) return;
    const targets = this.selectedKfs.size > 0
      ? [...this.selectedKfs.values()].map((x) => x.kf)
      : this._kfsAtCurrentTime();
    if (targets.length === 0) return;
    this.app.history.pushBefore(this.app.project, `关键帧插值: ${mode}`);
    for (const kf of targets) {
      if (mode === 'ease') {
        kf.interpIn = 'bezier'; kf.interpOut = 'bezier';
        kf.inInfluence = 38; kf.outInfluence = 38;
        kf.inSpeed = 0; kf.outSpeed = 0;
      } else if (mode === 'hold') {
        kf.interpOut = 'hold';
      } else {
        kf.interpIn = 'linear'; kf.interpOut = 'linear';
      }
    }
    this.render();
    this.app.refreshCurveEditor();
    this.app.renderNow(false);
    this.app.toast(`已应用 ${mode === 'ease' ? 'F9 缓入缓出' : mode === 'hold' ? '定格' : '线性'} (${targets.length} 帧)`);
  }

  setSelectedKfSideInterp(side, mode) {
    const comp = this.app.getActiveComp();
    if (!comp) return;
    const targets = this.selectedKfs.size > 0
      ? [...this.selectedKfs.values()].map((x) => x.kf)
      : this._kfsAtCurrentTime();
    if (targets.length === 0) {
      this.app.toast('请先选中关键帧或将播放头移至关键帧处');
      return;
    }
    this.app.history.pushBefore(this.app.project, `设置${side === 'in' ? '进入' : '离开'}插值`);
    for (const kf of targets) {
      if (side === 'in') {
        kf.interpIn = mode;
        if (mode === 'bezier') { kf.inInfluence = kf.inInfluence ?? 33; kf.inSpeed = kf.inSpeed ?? 0; }
      } else {
        kf.interpOut = mode;
        if (mode === 'bezier') { kf.outInfluence = kf.outInfluence ?? 33; kf.outSpeed = kf.outSpeed ?? 0; }
      }
    }
    this.render();
    this.app.refreshCurveEditor();
    this.app.renderNow(false);
    const modeLabel = mode === 'bezier' ? '贝塞尔' : mode === 'hold' ? '定格' : '线性';
    this.app.toast(`已设置${side === 'in' ? '进入' : '离开'}插值为${modeLabel} (${targets.length} 帧)`);
  }

  _kfsAtCurrentTime() {
    const comp = this.app.getActiveComp();
    const out = [];
    for (const l of comp.layers) {
      if (!this.app.selectedLayerIds.has(l.id)) continue;
      for (const ap of collectAnimatedProps(l)) {
        for (const kf of ap.prop.keyframes) {
          if (Math.abs(kf.time - this.app.currentTime) < 0.05) out.push(kf);
        }
      }
    }
    return out;
  }

  copySelectedKfs() {
    if (this.selectedKfs.size === 0) return false;
    const items = [...this.selectedKfs.values()];
    const minT = Math.min(...items.map((x) => x.kf.time));
    this.clipboardKfs = items.map((x) => ({
      layerId: x.layerId,
      propPath: x.propPath,
      dt: x.kf.time - minT,
      kf: structuredClone(x.kf),
    }));
    this.app.toast(`已复制 ${this.clipboardKfs.length} 个关键帧`);
    return true;
  }

  pasteKfsAtCurrentTime() {
    const comp = this.app.getActiveComp();
    if (!comp || !this.clipboardKfs.length) return false;
    this.app.history.pushBefore(this.app.project, '粘贴关键帧');
    const baseT = this.app.currentTime;
    for (const entry of this.clipboardKfs) {
      const layer = comp.layers.find((l) => l.id === entry.layerId);
      const p = layer ? resolvePropByPath(layer, entry.propPath) : null;
      if (!p) continue;
      const nk = structuredClone(entry.kf);
      nk.id = `kf_${Math.random().toString(36).slice(2, 9)}`;
      nk.time = clamp(baseT + entry.dt, 0, comp.duration);
      p.animated = true;
      p.keyframes.push(nk);
      sortKeyframes(p.keyframes);
    }
    invalidateParticleCache();
    this.app.compositor.invalidateAllCaches();
    this.render();
    this.app.refreshCurveEditor();
    this.app.renderNow(false);
    this.app.toast(`已粘贴 ${this.clipboardKfs.length} 个关键帧`);
    return true;
  }

  deleteSelectedKfs() {
    const comp = this.app.getActiveComp();
    if (!comp || this.selectedKfs.size === 0) return false;
    this.app.history.pushBefore(this.app.project, '删除关键帧');
    const ids = new Set(this.selectedKfs.keys());
    for (const item of this.selectedKfs.values()) {
      const l = comp.layers.find((x) => x.id === item.layerId);
      const p = l ? resolvePropByPath(l, item.propPath) : null;
      if (p) p.keyframes = p.keyframes.filter((k) => !ids.has(k.id));
    }
    this.selectedKfs.clear();
    this.render();
    this.app.refreshCurveEditor();
    this.app.renderNow(false);
    return true;
  }

  stretchSelectedKfs(factor) {
    const comp = this.app.getActiveComp();
    if (!comp || this.selectedKfs.size < 2) {
      this.app.toast('请先在展开的属性轨道框选至少 2 个关键帧');
      return;
    }
    this.app.history.pushBefore(this.app.project, '拉伸关键帧时间');
    const items = [...this.selectedKfs.values()];
    const minT = Math.min(...items.map((x) => x.kf.time));
    for (const it of items) {
      it.kf.time = clamp(minT + (it.kf.time - minT) * factor, 0, comp.duration);
    }
    const seen = new Set();
    for (const it of items) {
      const k = `${it.layerId}:${it.propPath}`;
      if (!seen.has(k)) {
        seen.add(k);
        const l = comp.layers.find((x) => x.id === it.layerId);
        const p = l ? resolvePropByPath(l, it.propPath) : null;
        if (p) sortKeyframes(p.keyframes);
      }
    }
    this.render();
    this.app.refreshCurveEditor();
    this.app.renderNow(false);
    this.app.toast(`已按 ${factor}× 拉伸 ${items.length} 个关键帧`);
  }

  jumpToAdjacentKf(dir = 1) {
    const comp = this.app.getActiveComp();
    if (!comp) return;
    const cur = this.app.currentTime;
    const times = [];
    for (const l of comp.layers) {
      if (this.app.selectedLayerIds.size > 0 && !this.app.selectedLayerIds.has(l.id)) continue;
      for (const ap of collectAnimatedProps(l)) {
        for (const kf of ap.prop.keyframes) times.push(kf.time);
      }
    }
    times.sort((a, b) => a - b);
    if (dir > 0) {
      const next = times.find((t) => t > cur + 1e-3);
      if (next !== undefined) this.app.setTime(next);
    } else {
      for (let i = times.length - 1; i >= 0; i--) {
        if (times[i] < cur - 1e-3) { this.app.setTime(times[i]); break; }
      }
    }
  }
}
