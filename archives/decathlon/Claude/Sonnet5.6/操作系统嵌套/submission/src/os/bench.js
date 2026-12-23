// 录制与自动化接口：window.bench {version, ready, reset, inspect}
import { APPS } from '../apps/index.js';

export function createBench(os) {
  const inspect = () => {
    const systems = os.nodes.all().map((n) => ({
      id: n.id,
      parentId: n.parent ? n.parent.id : null,
      name: n.id === 'outer' ? os.settings.name : n.id,
      state: n.state,
    }));
    const windows = [];
    for (const w of os.wm.wins.values()) {
      windows.push({ id: w.id, systemId: 'outer', appId: w.appId, title: w.title, state: w.state });
    }
    // 子系统窗口信息取自各层提交的布局
    const walk = (node) => {
      const layers = node.disp.layout || [];
      for (const l of layers) {
        if (l.group === undefined || l.group === null) continue;
        const a = l.attrs || {};
        windows.push({ id: node.id + ':' + a['data-window-id'], systemId: node.id, appId: a['data-app-id'], title: a['data-title'], state: a['data-state'] });
      }
      for (const c of node.children.values()) walk(c);
    };
    for (const c of os.nodes.root.children.values()) walk(c);
    const projections = [];
    for (const w of windows) if (w.appId === 'projection') {
      const nodeId = w.systemId;
      if (nodeId === 'outer') continue;
      const node = os.nodes.byId.get(nodeId);
      const layer = (node?.disp.layout || []).find((l) => l.attrs && nodeId + ':' + l.attrs['data-window-id'] === w.id);
      const a = layer?.attrs || {};
      projections.push({ windowId: w.id, systemId: nodeId, sourceSystemId: a['data-source-system-id'], sourceWindowId: a['data-source-system-id'] + ':' + a['data-source-window-id'], sourceAppId: a['data-source-app-id'], state: w.state });
    }
    for (const [view, pj] of os.services.projections) {
      const win = os.wm.projections.get(view);
      if (!win) continue;
      projections.push({ windowId: win.id, systemId: 'outer', sourceSystemId: pj.sourceSystem, sourceWindowId: pj.sourceSystem + ':w' + pj.win, sourceAppId: pj.app, state: pj.paused ? 'paused' : win.state === 'min' ? 'minimized' : 'live' });
    }
    const players = [], charts = [];
    for (const r of os.services.reports.values()) {
      const windowId = r.systemId + ':w' + r.windowId;
      if (r.kind === 'player') players.push({ windowId, systemId: r.systemId, state: r.state, position: r.position, duration: r.duration, rate: r.rate, scene: r.scene, frameTime: r.frameTime });
      else if (r.kind === 'charts') charts.push({ windowId, systemId: r.systemId, sourceTitle: r.sourceTitle, range: r.range, chartType: r.chartType, connectionState: r.connectionState });
    }
    const browsers = os.browserViews ? os.browserViews().map(({ windowId, tabId, url, loadState }) => ({ windowId, tabId, url, loadState })) : [];
    return { systems, windows, browsers, players, charts, projections, apps: Object.keys(APPS), step: os.kernel.step };
  };
  return {
    version: 1,
    ready: () => document.body.classList.contains('ready'),
    reset: () => os.reset(),
    inspect,
  };
}
