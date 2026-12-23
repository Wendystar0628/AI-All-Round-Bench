// 键盘快捷键（AE 习惯）。输入框中打字时不拦截
import { store } from '../core/store.js';
import * as A from './actions.js';
import { animPaths } from './timeline.js';
import { toast, closeMenu } from './dom.js';

const typing = (el) => {
  if (!el) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  if (el.tagName !== 'INPUT') return false;
  return !['checkbox', 'range', 'color', 'button'].includes(el.type);
};

export const SHORTCUTS = [
  ['播放与时间', [['空格', '播放／暂停（按住并拖动画布为抓手）'], ['PageUp / PageDown', '上一帧／下一帧（Shift 为 10 帧）'], ['Home / End', '开头／结尾'], ['J / K', '上一个／下一个关键帧'], ['B / N', '设置工作区起点／终点'], ['I / O', '跳到图层入点／出点']]],
  ['关键帧', [['F9', '缓动'], ['Shift+F9', '缓入'], ['Ctrl+Shift+F9', '缓出'], ['P S R T A', '显示 位置／缩放／旋转／不透明度／锚点'], ['U', '显示带动画的属性，再按显示全部'], ['Ctrl+C / Ctrl+V', '复制／在当前时间粘贴'], ['Alt 拖动首尾关键帧', '拉伸所选关键帧']]],
  ['图层', [['Ctrl+Shift+C', '预合成'], ['Ctrl+D', '复制图层'], ['Delete', '删除'], ['[ / ]', '入点／出点对齐当前时间'], ['Alt+[ / Alt+]', '裁剪入点／出点'], ['Ctrl+Shift+D', '拆分图层'], ['Ctrl+[ / Ctrl+]', '下移／上移一层'], ['方向键', '微移位置（Shift 为 10 像素）']]],
  ['工具', [['V H Z', '选择／抓手／缩放'], ['W Y', '旋转／锚点'], ['Q', '矩形／椭圆'], ['G', '钢笔'], ['Shift+T', '文字'], ['C', '摄像机'], ['Ctrl+P', '图钉']]],
  ['工程', [['Ctrl+Z', '撤销'], ['Ctrl+Shift+Z / Ctrl+Y', '重做'], ['Ctrl+S / Ctrl+O', '保存／打开工程'], ['Ctrl+N', '新建合成'], ['Ctrl+Shift+H', '显示／隐藏画布辅助'], ['Ctrl+G / Ctrl+Shift+G', '节点封装成组／解组']]],
];

export function installShortcuts(app) {
  let clipKind = null;
  let spaceUsed = false, spaceHeld = false;
  const setTool = (t) => { store.view.tool = t; app.toolChanged(); };
  const nudge = (dx, dy) => {
    const layers = store.selectedLayers().filter((l) => !l.locked && l.type !== 'audio');
    if (!layers.length) return false;
    store.commit('微移图层', () => {
      const t = store.frameTime();
      for (const L of layers) {
        const p = store.scene.value(store.comp, L.id, 'transform.position', t);
        store.writeProp(store.prop(L.id, 'transform.position'), [p[0] + dx, p[1] + dy, p[2] || 0], t);
      }
    }, 'value');
    return true;
  };
  const inNodes = () => app.tab === 'nodes' && app.focusArea === 'nodes';

  addEventListener('pointerdown', () => { if (spaceHeld) spaceUsed = true; }, true);
  addEventListener('keyup', (e) => {
    if (e.code !== 'Space') return;
    if (spaceHeld) {
      spaceHeld = false;
      app.viewport.setSpace(false);
      if (!spaceUsed) app.togglePlay();
      e.preventDefault();
    }
  });
  addEventListener('blur', () => { spaceHeld = false; app.viewport.setSpace(false); });
  addEventListener('keydown', (e) => {
    if (store.exporting) return;
    if (document.querySelector('.modal-overlay')) return;
    const ctrl = e.ctrlKey || e.metaKey, shift = e.shiftKey, alt = e.altKey;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (typing(e.target)) {
      if (ctrl && k === 's') { e.preventDefault(); e.target.blur(); app.saveProject(); }
      return;
    }
    const done = () => { e.preventDefault(); app.refresh(); };
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { spaceHeld = true; spaceUsed = false; app.viewport.setSpace(true); } return; }
    if (k === 'Escape') { closeMenu(); if (app.viewport.penPath) app.viewport.cancelPen(); else if (app.viewport.editPathLayer) app.viewport.editPathLayer = null; else { store.selectedKeys = []; store.selectedNodes = []; store.select([]); } return done(); }
    if (k === 'Enter' && app.viewport.penPath) { app.viewport.finishPen(false); return done(); }
    if (k === 'F9') { A.easeKeys(ctrl && shift ? 'out' : shift ? 'in' : 'easy', animPaths); return done(); }
    if (ctrl) {
      if (k === 'z') { if (shift) app.redo(); else app.undo(); return done(); }
      if (k === 'y') { app.redo(); return done(); }
      if (k === 's') { app.saveProject(); return done(); }
      if (k === 'o') { app.openProject(); return done(); }
      if (k === 'n') { app.compDialog(null); return done(); }
      if (k === 'c' && shift) { A.precompose(); return done(); }
      if (k === 'c') {
        if (inNodes()) { clipKind = 'nodes'; return done(); }
        if (store.selectedKeys.length) { A.copyKeys(); clipKind = 'keys'; } else { A.copyLayers(); clipKind = 'layers'; }
        return done();
      }
      if (k === 'v') {
        if (clipKind === 'nodes' && inNodes()) app.nodes.duplicate();
        else if (clipKind === 'keys') A.pasteKeys();
        else A.pasteLayers();
        return done();
      }
      if (k === 'd' && shift) { A.splitLayer(); return done(); }
      if (k === 'd') { if (inNodes()) app.nodes.duplicate(); else A.duplicateLayers(); return done(); }
      if (k === 'a') { store.select(store.comp.layers.filter((l) => !l.locked).map((l) => l.id)); return done(); }
      if (k === 'p') { setTool('pin'); return done(); }
      if (k === 'g') { if (app.tab !== 'nodes') return done(); if (shift) app.nodes.ungroup(); else app.nodes.group(); return done(); }
      if (k === 'h' && shift) { store.view.overlays = !store.view.overlays; app.viewport.buildBar(); return done(); }
      if (k === '[' || k === ']') { A.nudgeLayerOrder(k === ']' ? -1 : 1); return done(); }
      return;
    }
    if (alt) {
      if (e.code === 'BracketLeft') { A.trimLayers('in'); return done(); }
      if (e.code === 'BracketRight') { A.trimLayers('out'); return done(); }
      return;
    }
    if (k === 'Delete' || k === 'Backspace') {
      if (inNodes() && store.selectedNodes.length) app.nodes.remove();
      else if (store.selectedKeys.length) A.deleteKeys();
      else if (app.viewport.selVert && (store.view.tool === 'pen')) toast('右键顶点可删除');
      else A.deleteLayers();
      return done();
    }
    if (k === 'PageUp') { app.step(shift ? -10 : -1); return done(); }
    if (k === 'PageDown') { app.step(shift ? 10 : 1); return done(); }
    if (k === 'Home') { store.setTime(0); return done(); }
    if (k === 'End') { store.setTime(store.comp.duration); return done(); }
    if (k.startsWith('Arrow')) {
      const s = shift ? 10 : 1;
      if (nudge(k === 'ArrowLeft' ? -s : k === 'ArrowRight' ? s : 0, k === 'ArrowUp' ? -s : k === 'ArrowDown' ? s : 0)) return done();
      if (k === 'ArrowLeft' || k === 'ArrowRight') { app.step(k === 'ArrowLeft' ? -s : s); return done(); }
      return;
    }
    if (shift && k === 't') { setTool('text'); return done(); }
    const tools = { v: 'select', h: 'hand', z: 'zoom', w: 'rotate', y: 'anchor', g: 'pen', c: 'camera' };
    if (tools[k]) { setTool(tools[k]); return done(); }
    if (k === 'q') { setTool(store.view.tool === 'rect' ? 'ellipse' : 'rect'); return done(); }
    if (['p', 's', 'r', 't', 'a'].includes(k)) { app.timeline.showProp(k.toUpperCase()); return done(); }
    if (k === 'u') { app.timeline.cycleU(); return done(); }
    if (k === 'j') { A.jumpKey(-1, animPaths); return done(); }
    if (k === 'k') { A.jumpKey(1, animPaths); return done(); }
    if (k === 'b' || k === 'n') {
      const c = store.comp, t = store.frameTime();
      store.commit('设置工作区', () => { if (k === 'b') { c.workStart = Math.min(t, c.duration - 1 / c.fps); if (c.workEnd <= c.workStart) c.workEnd = c.duration; } else { c.workEnd = Math.max(t + 1 / c.fps, 1 / c.fps); if (c.workStart >= c.workEnd) c.workStart = 0; } });
      app.restartAudio();
      return done();
    }
    if (k === 'i' || k === 'o') { const L = store.primary; if (L) store.setTime(k === 'i' ? L.inPoint : L.outPoint - 1 / store.comp.fps); return done(); }
    if (k === '[') { A.moveLayersToTime('in'); return done(); }
    if (k === ']') { A.moveLayersToTime('out'); return done(); }
    if (k === '+' || k === '=') { app.timeline.zoomAround(app.timeline.pxPerSec * 1.3, app.timeline.timeToX(store.time)); return done(); }
    if (k === '-') { app.timeline.zoomAround(app.timeline.pxPerSec / 1.3, app.timeline.timeToX(store.time)); return done(); }
  });
}
