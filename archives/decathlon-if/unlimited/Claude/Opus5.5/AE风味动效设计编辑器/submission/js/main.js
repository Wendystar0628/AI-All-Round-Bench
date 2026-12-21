'use strict';
// ============ 界面缩放：超大窗口（如 3840×2160）时整体放大界面，保持与 1080p 相同的布局比例 ============
const UIScale = {
  z: 1,
  apply() {
    const z = (innerWidth >= 2400 && innerHeight >= 1300) ? Math.min(innerWidth / 1920, innerHeight / 1080) : 1;
    const changed = z !== this.z; this.z = z;
    const app = document.getElementById('app');
    for (const id of ['app', 'menuPop', 'toast']) { const e = document.getElementById(id); if (e) e.style.zoom = z === 1 ? '' : String(z); }
    if (z !== 1) { app.style.height = innerHeight / z + 'px'; app.style.width = innerWidth / z + 'px'; if (changed) document.documentElement.style.setProperty('--bottomH', Math.round(innerHeight / z * 0.35) + 'px'); }
    else { app.style.height = ''; app.style.width = ''; if (changed) document.documentElement.style.setProperty('--bottomH', '35vh'); }
  },
};
window.addEventListener('resize', () => UIScale.apply());

// ============ 启动与逐帧导出接口 ============
const Boot = {
  ready: null,
  start() {
    let ok;
    this.ready = new Promise(r => ok = r);
    UIScale.apply();
    try {
      Toolbar.init(); Viewer.init(); Timeline.init(); Inspector.init(); NodeView.init(); Keys.init(); Splitters.init();
      App.setProject(Demo.build(), false); App.isDemo = true; History.init();
      App.sel.layers = [];
      Viewer.fit(); App.flush();
      App.status('已载入示例「锻字」。空格播放；首次点击后启用声音。');
    } catch (e) { console.error(e); App.status('初始化失败：' + e.message); }
    // 预热：生成字形与几何缓存
    setTimeout(() => { try { App.flush(); } catch (e) { } ok(true); }, 30);
  },
};
window.addEventListener('load', () => Boot.start());

// 导出导演：按阶段切换所选图层，使属性面板与时间轴展示当前阶段的工程内容
// 计划项：[起始秒, 图层名, 时间轴视图('tl'|'graph'), 曲线视图中显示的属性 key]
const Director = {
  plan: [[0, '字源', 'tl'], [3.45, '字块', 'tl'], [6.0, '锤', 'graph', 'rotation'], [9.75, '火星', 'tl'], [11.0, '字块', 'tl']],
  cur: -1,
  apply(t) {
    const c = App.comp; let idx = -1; this.plan.forEach((p, i) => { if (t >= p[0]) idx = i; });
    const step = this.plan[idx]; if (!step) return;
    const L = Model.layerByName(c, step[1]); if (!L) return;
    if (this.cur !== idx || App.sel.layers[0] !== L.id) {
      this.cur = idx;
      App.sel.layers = [L.id]; App.sel.props.clear(); App.sel.keys.clear();
      Timeline.expanded.clear(); Timeline.revealMap.clear(); Timeline.expanded.add(L.id + '');
      const set = new Set(); for (const f of Model.flatProps(L)) if (Anim.isAnimated(f.node.prop) || f.node.prop.xOn) set.add(f.node.prop.id);
      if (set.size) Timeline.revealMap.set(L.id, set);
      Timeline.mode = step[2] || 'tl'; Timeline.updTabs();
      if (step[3]) { const f = Model.flatProps(L).find(x => x.node.key === step[3] && x.path[0] === '变换'); if (f) App.sel.props.add(f.node.prop.id); }
      Graph.speed = false; Graph.autoFit = true;
      App.flags.add('struct');
    }
  },
};

window.videoExport = {
  runs: ['demo'],
  fps: 60,
  async begin(runId, opts = {}) {
    await Boot.ready;
    if (runId !== 'demo') throw new Error('未知的导出段：' + runId);
    if (App.playing) App.pause();
    App.exportMode = true; document.body.classList.add('exporting');
    App.setProject(Demo.build(), false); History.init(); App.isDemo = true;
    Inspector.mode = null; Timeline.mode = 'tl'; Timeline.updTabs();
    this.fps = opts.fps || 60;
    Viewer.fit(true); Timeline.fitAll();
    App.times[App.compId] = 0; Director.cur = -1; Director.apply(0); App.flags.add('struct'); App.flags.add('time'); App.flush();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { frames: Math.round(App.comp.duration * this.fps) };
  },
  async frame(i) {
    const t = Math.min(i / this.fps, App.comp.duration - 1e-4);
    App.times[App.compId] = t; Director.apply(t);
    App.flags.add('time'); App.flags.add('vals');
    if (App._raf) { cancelAnimationFrame(App._raf); App._raf = 0; }
    App.flush();
    GLX.gl.finish();
    await new Promise(r => requestAnimationFrame(() => r()));
  },
  end() { App.exportMode = false; document.body.classList.remove('exporting'); Timeline.mode = 'tl'; Timeline.updTabs(); App.request('struct'); },
};
