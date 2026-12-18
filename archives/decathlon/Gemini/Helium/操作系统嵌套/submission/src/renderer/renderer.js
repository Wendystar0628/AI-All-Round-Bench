// Nested OS Main Renderer Orchestrator
// - Owns Outer desktop icons, taskbar, start menu, window manager (drag/resize/snap/min/max/focus/z-order)
// - Hosts recursive Subsystem Desktop views (each driven by its own kernel.sys & wm.sys!)
// - Hosts cross-layer Projection windows (outer & intermediate ancestors)
// - Coordinates cross-layer File Manager drag-and-drop (with drop highlight + overwrite confirmation)
// - Exposes window.bench (version, ready, reset, inspect) per Appendix specification

import { icon } from './ui/icons.js';
import {
  mountOuterFiles,
  mountSpreadsheet,
  mountEditor,
  mountTasksManager,
  mountSettings,
  mountBrowser,
  mountHelp,
  mountWidgetsDrawer,
  mountNotifDrawer,
} from './ui/apps-outer.js';
import { mountSubsystemView, mountChartsUI } from './ui/subsystem-view.js';
import { mountPlayerUI } from './ui/player-ui.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const outerDesktop = document.getElementById('outer-desktop');
const outerArea = document.getElementById('outer-area');
const outerIcons = document.getElementById('outer-icons');
const outerWindowsEl = document.getElementById('outer-windows');
const snapGhost = document.getElementById('outer-snap-ghost');
const startBtn = document.getElementById('outer-start-btn');
const startMenu = document.getElementById('outer-start-menu');
const pinnedEl = document.getElementById('outer-pinned');
const tbWinsEl = document.getElementById('outer-tb-windows');
const widgetsBtn = document.getElementById('outer-widgets-btn');
const notifBtn = document.getElementById('outer-notif-btn');
const clockEl = document.getElementById('outer-clock');
const widgetsDrawer = document.getElementById('outer-widgets-drawer');
const notifDrawer = document.getElementById('outer-notif-drawer');
const toastContainer = document.getElementById('toast-container');
const ctxRoot = document.getElementById('context-menu-root');
const modalRoot = document.getElementById('modal-root');
const dragGhostRoot = document.getElementById('drag-ghost-root');

let osState = null;
let sceneCache = new Map(); // hash -> sceneJson
let readyResolved = false;
let readyResolveFn = null;
const readyPromise = new Promise((r) => { readyResolveFn = r; });

// Outer window state
let nextOuterWinNum = 1;
let outerWins = []; // [{ id, appId, title, x, y, w, h, z, state, dirty, meta, restoreRect, el, ctrl }]
let focusedWinId = null;
let startOpen = false;
let widgetsOpen = false;
let notifOpen = false;
let lastScale = 1.0;

const OUTER_DESKTOP_APPS = [
  { appId: 'files', title: '文件管理器' },
  { appId: 'spreadsheet', title: '电子表格' },
  { appId: 'browser', title: '浏览器' },
  { appId: 'editor', title: '文本与程序编辑器' },
  { appId: 'tasks', title: '任务管理器' },
  { appId: 'settings', title: '设置' },
  { appId: 'subsystem_new', title: '新建子系统' },
  { appId: 'help', title: '操作说明' },
];

const OUTER_START_APPS = [
  ['files', '文件管理器', 'launch-files'],
  ['spreadsheet', '电子表格', 'launch-spreadsheet'],
  ['widgets', '小组件', 'launch-widgets'],
  ['editor', '文本与程序编辑器', 'launch-editor'],
  ['browser', '浏览器', 'launch-browser'],
  ['tasks', '任务管理器', 'launch-tasks'],
  ['settings', '设置', 'launch-settings'],
];

// ---- Toast & Modals ----
function toast(title, body) {
  if (osState && osState.outer.settings.dnd) return;
  const el = document.createElement('div');
  el.className = 'toast-item';
  el.innerHTML = `<div class="toast-title">${esc(title)}</div><div class="toast-body">${esc(body)}</div>`;
  toastContainer.appendChild(el);
  setTimeout(() => { el.remove(); }, 3400);
}

function closeMenus() {
  ctxRoot.innerHTML = '';
}

function showContextMenu(x, y, items) {
  closeMenus();
  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.innerHTML = items.map((it, idx) => it === '-' ? `<div class="ctx-sep"></div>` : `<button class="ctx-item" data-i="${idx}" ${it.disabled ? 'disabled' : ''}><span>${esc(it.label)}</span></button>`).join('');
  ctxRoot.appendChild(menu);
  const mw = menu.offsetWidth || 180;
  const mh = menu.offsetHeight || 160;
  menu.style.left = `${Math.min(window.innerWidth - mw - 6, Math.max(4, x))}px`;
  menu.style.top = `${Math.min(window.innerHeight - mh - 6, Math.max(4, y))}px`;
  menu.querySelectorAll('.ctx-item').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const it = items[Number(btn.getAttribute('data-i'))];
      closeMenus();
      if (it && it.action) it.action();
    });
  });
}

function promptText(title, label, defaultVal = '') {
  return new Promise((resolve) => {
    const bd = document.createElement('div');
    bd.className = 'modal-backdrop';
    bd.innerHTML = `
      <div class="modal-box">
        <div class="modal-title">${esc(title)}</div>
        <div class="modal-body">${esc(label)}</div>
        <input class="field-input" value="${esc(defaultVal)}" style="width:100%" />
        <div class="modal-actions">
          <button class="btn" data-act="cancel">取消</button>
          <button class="btn btn-primary" data-act="ok">确定</button>
        </div>
      </div>
    `;
    modalRoot.appendChild(bd);
    const inp = bd.querySelector('input');
    inp.focus();
    inp.select();
    const finish = (v) => { bd.remove(); resolve(v); };
    bd.querySelector('[data-act="cancel"]').addEventListener('click', () => finish(null));
    bd.querySelector('[data-act="ok"]').addEventListener('click', () => finish(inp.value.trim() || null));
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(inp.value.trim() || null);
      else if (e.key === 'Escape') finish(null);
    });
  });
}

function confirmDialog(title, body, okLabel = '确认', danger = false) {
  return new Promise((resolve) => {
    const bd = document.createElement('div');
    bd.className = 'modal-backdrop';
    bd.innerHTML = `
      <div class="modal-box">
        <div class="modal-title">${esc(title)}</div>
        <div class="modal-body">${esc(body)}</div>
        <div class="modal-actions">
          <button class="btn" data-act="cancel">取消</button>
          <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="ok">${esc(okLabel)}</button>
        </div>
      </div>
    `;
    modalRoot.appendChild(bd);
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); finish(false); }
    };
    window.addEventListener('keydown', onKey, true);
    const finish = (v) => { window.removeEventListener('keydown', onKey, true); bd.remove(); resolve(v); };
    bd.querySelector('[data-act="cancel"]').addEventListener('click', () => finish(false));
    bd.querySelector('[data-act="ok"]').addEventListener('click', () => finish(true));
  });
}

function confirmUnsaved(title) {
  return new Promise((resolve) => {
    const bd = document.createElement('div');
    bd.className = 'modal-backdrop';
    bd.innerHTML = `
      <div class="modal-box">
        <div class="modal-title">工作簿有未保存修改</div>
        <div class="modal-body">“${esc(title)}” 尚有未保存的更改，是否保存后再继续？</div>
        <div class="modal-actions">
          <button class="btn" data-act="cancel">取消</button>
          <button class="btn btn-danger" data-act="discard">放弃更改</button>
          <button class="btn btn-primary" data-act="save">保存</button>
        </div>
      </div>
    `;
    modalRoot.appendChild(bd);
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); finish('cancel'); }
    };
    window.addEventListener('keydown', onKey, true);
    const finish = (v) => { window.removeEventListener('keydown', onKey, true); bd.remove(); resolve(v); };
    bd.querySelector('[data-act="cancel"]').addEventListener('click', () => finish('cancel'));
    bd.querySelector('[data-act="discard"]').addEventListener('click', () => finish('discard'));
    bd.querySelector('[data-act="save"]').addEventListener('click', () => finish('save'));
  });
}

function openSnapshotDialog(parentSysId, snapPath) {
  const fname = snapPath.split('/').pop();
  const match = /^(inner-\d+)-/.exec(fname);
  const origSysId = match ? match[1] : null;
  const bd = document.createElement('div');
  bd.className = 'modal-backdrop';
  bd.innerHTML = `
    <div class="modal-box" style="width:420px">
      <div class="modal-title">子树快照操作 · ${esc(fname)}</div>
      <div class="modal-body">快照位于 <code>${esc(parentSysId)}:${esc(snapPath)}</code>。可恢复至原实例或分叉启动全新独立子树：</div>
      <div style="display:flex;flex-direction:column;gap:7px">
        ${origSysId ? `<button class="btn btn-primary" data-act="restore">恢复至原实例 (${esc(origSysId)})</button>` : ''}
        <button class="btn" data-act="fork">从此快照分叉启动新子树</button>
        <button class="btn" data-act="export">导出快照到本机…</button>
        <button class="btn" data-act="cancel">取消</button>
      </div>
    </div>
  `;
  modalRoot.appendChild(bd);
  const finish = () => bd.remove();
  const resBtn = bd.querySelector('[data-act="restore"]');
  if (resBtn) {
    resBtn.addEventListener('click', async () => {
      finish();
      const r = await window.osBridge.snap.restore(origSysId, parentSysId, snapPath);
      if (r && r.ok) {
        toast('快照已恢复', `已恢复 ${r.sysId}`);
        if (parentSysId === 'outer' && !outerWins.some((w) => w.appId === 'subsystem' && w.meta && w.meta.childSysId === r.sysId)) {
          openOuterWindow('subsystem', { childSysId: r.sysId, title: `子系统 · ${r.sysId}` });
        }
      } else {
        toast('恢复失败', (r && r.error) || '未知错误');
      }
    });
  }
  bd.querySelector('[data-act="fork"]').addEventListener('click', async () => {
    finish();
    const r = await window.osBridge.snap.fork(parentSysId, parentSysId, snapPath);
    if (r && r.ok) {
      if (parentSysId === 'outer') {
        openOuterWindow('subsystem', { childSysId: r.sysId, title: `子系统 · ${r.sysId}` });
      } else {
        window.osBridge.wm.msg(parentSysId, {
          type: 'open_window', appId: 'subsystem', title: `子系统 · ${r.sysId}`, meta: { childSysId: r.sysId },
        });
      }
      toast('分叉成功', `已启动独立分支 ${r.sysId}`);
    } else {
      toast('分叉失败', (r && r.error) || '未知错误');
    }
  });
  bd.querySelector('[data-act="export"]').addEventListener('click', () => {
    finish();
    window.osBridge.fs.exportHost(parentSysId, snapPath);
  });
  bd.querySelector('[data-act="cancel"]').addEventListener('click', finish);
}

// ---- Cross-Layer File Drag-and-Drop (2.11) ----
let fileDrag = null; // { srcSysId, srcPath, name, sx, sy, active, ghost, hoveredTarget }
function beginFileDrag(e, srcSysId, srcPath, name) {
  fileDrag = { srcSysId, srcPath, name, sx: e.clientX, sy: e.clientY, active: false, ghost: null, hoveredTarget: null };
}

window.addEventListener('pointermove', (e) => {
  if (!fileDrag) return;
  if (!fileDrag.active && Math.hypot(e.clientX - fileDrag.sx, e.clientY - fileDrag.sy) > 8) {
    fileDrag.active = true;
    const g = document.createElement('div');
    g.className = 'drag-file-ghost';
    g.innerHTML = `${icon('file', 14)}<span>${esc(fileDrag.srcSysId)}:${esc(fileDrag.name)}</span>`;
    dragGhostRoot.appendChild(g);
    fileDrag.ghost = g;
  }
  if (!fileDrag.active) return;
  fileDrag.ghost.style.left = `${e.clientX + 12}px`;
  fileDrag.ghost.style.top = `${e.clientY + 12}px`;

  if (fileDrag.hoveredTarget) {
    fileDrag.hoveredTarget.classList.remove('drop-target-active');
    const oldB = fileDrag.hoveredTarget.querySelector('.drop-target-banner');
    if (oldB) oldB.remove();
    fileDrag.hoveredTarget = null;
  }
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const dropZone = el && el.closest('[data-drop-sys]');
  if (dropZone) {
    fileDrag.hoveredTarget = dropZone;
    dropZone.classList.add('drop-target-active');
    const b = document.createElement('div');
    b.className = 'drop-target-banner';
    b.textContent = `投放到 ${dropZone.getAttribute('data-drop-sys')}:${dropZone.getAttribute('data-drop-dir')}`;
    dropZone.appendChild(b);
  }
});

function cancelFileDrag() {
  if (!fileDrag) return;
  const fd = fileDrag;
  fileDrag = null;
  if (fd.ghost) fd.ghost.remove();
  if (fd.hoveredTarget) {
    fd.hoveredTarget.classList.remove('drop-target-active');
    const oldB = fd.hoveredTarget.querySelector('.drop-target-banner');
    if (oldB) oldB.remove();
  }
}
window.addEventListener('pointercancel', cancelFileDrag);

window.addEventListener('pointerup', async () => {
  if (!fileDrag) return;
  const fd = fileDrag;
  fileDrag = null;
  if (fd.ghost) fd.ghost.remove();
  if (fd.hoveredTarget) {
    fd.hoveredTarget.classList.remove('drop-target-active');
    const oldB = fd.hoveredTarget.querySelector('.drop-target-banner');
    if (oldB) oldB.remove();
    if (fd.active) {
      const dstSys = fd.hoveredTarget.getAttribute('data-drop-sys');
      const dstDir = fd.hoveredTarget.getAttribute('data-drop-dir') || '/';
      const srcDir = fd.srcPath.split('/').slice(0, -1).join('/') || '/';
      if (!(dstSys === fd.srcSysId && srcDir === dstDir)) {
        let res = await window.osBridge.fs.crossCopy(fd.srcSysId, fd.srcPath, dstSys, dstDir, false);
        if (res && res.conflict) {
          const ok = await confirmDialog('文件已存在', `${res.message}，是否覆盖？`, '覆盖', true);
          if (ok) {
            res = await window.osBridge.fs.crossCopy(fd.srcSysId, fd.srcPath, dstSys, dstDir, true);
          } else {
            return;
          }
        }
        if (res && res.ok) {
          toast('文件已传递', `${fd.srcSysId}:${fd.name} → ${dstSys}:${res.dstPath}`);
          // Refresh any open outer OR subsystem files window immediately!
          outerWins.filter((w) => w.appId === 'files' && w.ctrl && w.ctrl.refresh).forEach((w) => w.ctrl.refresh());
          if (dstSys !== 'outer' && osState) {
            const ds = osState.systems.find((s) => s.id === dstSys);
            if (ds && ds.wm && ds.wm.windows) {
              ds.wm.windows.filter((w) => w.appId === 'files').forEach((w) => {
                window.osBridge.app.msg(dstSys, 'files', w.id, { cmd: 'refresh' });
              });
            }
          }
        } else if (res && res.error) {
          toast('传递失败', res.error);
        }
      }
    }
  }
});

// ---- Shared Environment passed to all Apps & Subsystems ----
const env = {
  promptText,
  confirmUnsaved,
  confirmStop: (cid) => confirmDialog('停止子系统', `确认停止并关闭 ${cid} 及其全部后代子系统？已保存的快照仍可重新打开。`, '停止子树', true),
  toast,
  showContextMenu,
  beginFileDrag,
  toggleWidgets: (v) => { widgetsOpen = v != null ? v : !widgetsOpen; notifOpen = false; startOpen = false; syncDrawers(); },
  toggleNotifs: (v) => { notifOpen = v != null ? v : !notifOpen; widgetsOpen = false; startOpen = false; syncDrawers(); },
  setWindowDirty: (wid, d) => {
    const w = outerWins.find((x) => x.id === wid);
    if (w) {
      w.dirty = d;
      const dot = w.el.querySelector('.win-dirty-dot');
      if (dot) dot.style.display = d ? 'inline-block' : 'none';
    }
  },
  setWindowTitle: (wid, t) => {
    const w = outerWins.find((x) => x.id === wid);
    if (w) {
      w.title = t;
      const te = w.el.querySelector('[data-role="title"]');
      if (te) te.textContent = t;
      syncOuterTaskbar();
      reportOuterWindows();
    }
  },
  openSubsystemWindow: (parentId, sysId) => {
    if (parentId === 'outer') {
      openOuterWindow('subsystem', { childSysId: sysId, title: `子系统 · ${sysId}` });
    } else {
      window.osBridge.wm.msg(parentId, {
        type: 'open_window', appId: 'subsystem', title: `子系统 · ${sysId}`, meta: { childSysId: sysId },
      });
    }
  },
  createSubsystem: async (parentId) => {
    const res = await window.osBridge.sys.create(parentId || 'outer', {});
    if (!res || !res.ok) {
      toast('创建子系统失败', (res && res.error) || '未知错误');
      return;
    }
    if (parentId === 'outer') {
      openOuterWindow('subsystem', { childSysId: res.sysId, title: `子系统 · ${res.sysId}` });
    } else {
      window.osBridge.wm.msg(parentId, {
        type: 'open_window',
        appId: 'subsystem',
        title: `子系统 · ${res.sysId}`,
        meta: { childSysId: res.sysId },
      });
    }
    toast('子系统已启动', `${res.sysId} (L${res.depth}) 正在运行`);
  },
  openKernelEditor: (parentId, childId) => {
    const path = `/Subsystems/${childId}/kernel.sys`;
    if (parentId === 'outer') {
      openOuterWindow('editor', { path, title: `内核源码 - ${childId}/kernel.sys` });
    } else {
      window.osBridge.wm.msg(parentId, {
        type: 'open_window',
        appId: 'editor',
        title: `内核源码 - ${childId}/kernel.sys`,
        meta: { path },
      });
    }
  },
  openFile: (sysId, filePath) => {
    const lower = String(filePath || '').toLowerCase();
    if (lower.endsWith('.snap')) {
      openSnapshotDialog(sysId, filePath);
      return;
    }
    if (sysId === 'outer') {
      if (lower.endsWith('.sheet')) openOuterWindow('spreadsheet', { path: filePath });
      else openOuterWindow('editor', { path: filePath });
    } else {
      if (lower.endsWith('.scene') || lower.endsWith('.rec')) {
        window.osBridge.wm.msg(sysId, { type: 'open_window', appId: 'player', meta: { scene: filePath } });
      } else {
        window.osBridge.wm.msg(sysId, { type: 'open_window', appId: 'editor', meta: { path: filePath } });
      }
    }
  },
  pickSceneFile: async (sysId) => {
    const candidates = [];
    for (const dir of ['/Demo', '/Documents']) {
      const r = await window.osBridge.fs.list(sysId, dir);
      if (r && r.ok && r.entries) {
        for (const e of r.entries) {
          if (e.type === 'file' && (e.name.endsWith('.scene') || e.name.endsWith('.rec'))) {
            candidates.push(e.path);
          }
        }
      }
    }
    if (!candidates.length) return promptText('打开场景或排演记录', '输入路径：', '/Demo/helicopter-24.scene');
    return new Promise((resolve) => {
      const bd = document.createElement('div');
      bd.className = 'modal-backdrop';
      bd.innerHTML = `
        <div class="modal-box">
          <div class="modal-title">打开场景资源或排演记录 (${esc(sysId)})</div>
          <div style="display:flex;flex-direction:column;gap:5px;max-height:220px;overflow-y:auto">
            ${candidates.map((p) => `<button class="btn" style="justify-content:flex-start" data-pick="${esc(p)}">${esc(p)}</button>`).join('')}
          </div>
          <input class="field-input mono" value="${esc(candidates[0])}" placeholder="或手动输入路径" />
          <div class="modal-actions">
            <button class="btn" data-act="cancel">取消</button>
            <button class="btn btn-primary" data-act="ok">打开</button>
          </div>
        </div>
      `;
      modalRoot.appendChild(bd);
      const inp = bd.querySelector('input');
      const finish = (v) => { bd.remove(); resolve(v); };
      bd.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => finish(b.getAttribute('data-pick'))));
      bd.querySelector('[data-act="cancel"]').addEventListener('click', () => finish(null));
      bd.querySelector('[data-act="ok"]').addEventListener('click', () => finish(inp.value.trim() || null));
    });
  },
  focusParentOf: (sysId) => {
    if (!osState) return;
    const sys = osState.systems.find((s) => s.id === sysId);
    if (!sys) return;
    if (sys.parentId === 'outer') {
      const w = outerWins.find((x) => x.appId === 'subsystem' && x.meta && x.meta.childSysId === sysId);
      if (w) focusOuterWindow(w.id);
    } else {
      const pSys = osState.systems.find((s) => s.id === sys.parentId);
      if (pSys && pSys.wm) {
        const pw = (pSys.wm.windows || []).find((x) => x.appId === 'subsystem' && x.meta && x.meta.childSysId === sysId);
        if (pw) window.osBridge.wm.msg(sys.parentId, { type: 'focus_window', winId: pw.id });
      }
    }
  },
  openProjectMenu: async (anchorBtn, srcSysId, srcWinId, srcAppId) => {
    const ancestors = await window.osBridge.proj.ancestors(srcSysId);
    const rect = anchorBtn.getBoundingClientRect();
    showContextMenu(rect.left, rect.bottom + 4, ancestors.map((aid) => {
      const label = aid === 'outer' ? '投送到 根系统 (outer)' : `投送到 祖先系统 (${aid})`;
      return {
        label,
        action: () => window.osBridge.proj.create(srcSysId, srcWinId, srcAppId, aid),
      };
    }));
    // Stamp required appendix attributes onto popup buttons immediately
    const menuItems = ctxRoot.querySelectorAll('.ctx-item');
    menuItems.forEach((btn, idx) => {
      btn.setAttribute('data-testid', 'project-target');
      btn.setAttribute('data-system-id', srcSysId);
      btn.setAttribute('data-window-id', srcWinId);
      btn.setAttribute('data-target-system-id', ancestors[idx]);
    });
  },
};

// ---- Outer Window Manager ----
function getOuterAreaSize() {
  const s = lastScale || 1.0;
  return {
    w: Math.max(400, outerDesktop.clientWidth || Math.round(window.innerWidth / s)),
    h: Math.max(260, (outerDesktop.clientHeight || Math.round(window.innerHeight / s)) - 46),
  };
}

function clampOuterRect(win) {
  const { w: aw, h: ah } = getOuterAreaSize();
  win.w = Math.max(300, Math.min(aw, win.w));
  win.h = Math.max(200, Math.min(ah, win.h));
  win.x = Math.max(0, Math.min(aw - win.w, win.x));
  win.y = Math.max(0, Math.min(ah - win.h, win.y));
}

function syncOuterZ() {
  outerWins.forEach((w, idx) => {
    w.z = 20 + idx * 2;
    w.el.style.zIndex = String(w.z);
    w.el.classList.toggle('focused', w.id === focusedWinId);
    w.el.classList.toggle('minimized', w.state === 'minimized');
    w.el.classList.toggle('maximized', w.state === 'maximized');
    w.el.style.left = `${w.x}px`;
    w.el.style.top = `${w.y}px`;
    w.el.style.width = `${w.w}px`;
    w.el.style.height = `${w.h}px`;
  });
}

function reportOuterWindows() {
  window.osBridge.reportOuterWindows(outerWins.map((w) => ({
    id: w.id,
    appId: w.appId,
    title: w.title,
    state: w.state,
  })));
}

function focusOuterWindow(winId) {
  const idx = outerWins.findIndex((w) => w.id === winId);
  if (idx < 0) return;
  const [w] = outerWins.splice(idx, 1);
  if (w.state === 'minimized') w.state = w.prevState || 'normal';
  outerWins.push(w);
  focusedWinId = w.id;
  syncOuterZ();
  syncOuterTaskbar();
  reportOuterWindows();
}

function defaultOuterRect(appId) {
  const { w: aw, h: ah } = getOuterAreaSize();
  const off = (outerWins.length % 6) * 26;
  if (appId === 'subsystem') {
    const sw = Math.min(aw - 144, Math.max(820, Math.round(aw * 0.78)));
    const sh = Math.min(ah - 24, Math.max(520, Math.round(ah * 0.86)));
    return { x: Math.max(24, Math.min(aw - sw, 128 + off)), y: Math.max(12, Math.min(ah - sh, 22 + off)), w: sw, h: sh };
  }
  if (appId === 'projection') {
    const pw = Math.min(aw - 144, Math.max(880, Math.round(aw * 0.68)));
    const ph = Math.min(ah - 40, Math.max(480, Math.round(ah * 0.76)));
    return { x: Math.max(24, Math.min(aw - pw, 128 + off)), y: Math.max(16, Math.min(ah - ph, 36 + off)), w: pw, h: ph };
  }
  if (appId === 'browser') {
    const bw = Math.min(aw - 144, 1140);
    return { x: Math.max(24, Math.min(aw - bw, 128 + off)), y: 24 + off, w: bw, h: Math.min(ah - 40, 680) };
  }
  if (appId === 'spreadsheet') {
    return { x: 128 + off, y: 36 + off, w: Math.min(aw - 140, 860), h: Math.min(ah - 56, 560) };
  }
  if (appId === 'tasks') {
    return { x: 132 + off, y: 38 + off, w: Math.min(aw - 144, 820), h: Math.min(ah - 56, 540) };
  }
  if (appId === 'settings') {
    return { x: 150 + off, y: 50 + off, w: 560, h: 520 };
  }
  if (appId === 'help') {
    return { x: 140 + off, y: 38 + off, w: Math.min(aw - 152, 840), h: Math.min(ah - 56, 580) };
  }
  return { x: 126 + off, y: 34 + off, w: Math.min(aw - 138, 760), h: Math.min(ah - 56, 510) };
}

function defaultOuterTitle(appId, meta) {
  if (meta && meta.title) return meta.title;
  const map = {
    files: '文件管理器',
    spreadsheet: '电子表格',
    editor: '文本与程序编辑器',
    tasks: '任务管理器',
    settings: '设置',
    browser: '浏览器',
    help: '操作说明',
    subsystem: '子系统',
    projection: '跨层投送视图',
  };
  return map[appId] || appId;
}

function openOuterWindow(appId, meta = {}) {
  const id = meta.fixedId || ('outer-w' + (nextOuterWinNum++));
  const existing = outerWins.find((w) => w.id === id);
  if (existing) { focusOuterWindow(existing.id); return existing; }

  const rect = defaultOuterRect(appId);
  const win = {
    id,
    appId,
    title: defaultOuterTitle(appId, meta),
    x: rect.x, y: rect.y, w: rect.w, h: rect.h,
    z: 20,
    state: 'normal',
    restoreRect: { ...rect },
    dirty: false,
    meta,
    el: null,
    ctrl: null,
  };
  clampOuterRect(win);

  const el = document.createElement('div');
  el.className = `app-window ${appId === 'subsystem' ? 'subsystem-win' : ''} ${appId === 'projection' ? 'projection-win' : ''}`;
  el.setAttribute('data-testid', 'app-window');
  el.setAttribute('data-system-id', 'outer');
  el.setAttribute('data-window-id', id);
  el.setAttribute('data-app-id', appId);
  if (appId === 'projection') {
    el.setAttribute('data-source-system-id', meta.sourceSystemId || '');
    el.setAttribute('data-source-window-id', meta.sourceWindowId || '');
    el.setAttribute('data-source-app-id', meta.sourceAppId || '');
  }

  el.innerHTML = `
    <div class="window-titlebar" data-testid="window-titlebar" data-system-id="outer" data-window-id="${id}">
      <div class="win-title-left">
        <span class="win-icon">${icon(appId === 'projection' ? (meta.sourceAppId || 'projection') : appId, 16)}</span>
        <span class="win-title-text" data-role="title">${esc(win.title)}</span>
        <span class="win-dirty-dot" style="display:none"></span>
      </div>
      <div class="win-controls">
        <button class="win-ctrl-btn" data-testid="window-minimize" data-system-id="outer" data-window-id="${id}" aria-label="最小化">—</button>
        <button class="win-ctrl-btn" data-testid="window-maximize" data-system-id="outer" data-window-id="${id}" aria-label="最大化">□</button>
        <button class="win-ctrl-btn close-btn" data-testid="window-close" data-system-id="outer" data-window-id="${id}" aria-label="关闭">×</button>
      </div>
    </div>
    <div class="window-body" data-role="body"></div>
    <div class="resize-handle resize-e" data-testid="window-resize" data-system-id="outer" data-window-id="${id}" data-edge="e"></div>
    <div class="resize-handle resize-w" data-edge="w"></div>
    <div class="resize-handle resize-n" data-edge="n"></div>
    <div class="resize-handle resize-s" data-edge="s"></div>
    <div class="resize-handle resize-se" data-edge="se"></div>
    <div class="resize-handle resize-sw" data-edge="sw"></div>
    <div class="resize-handle resize-ne" data-edge="ne"></div>
    <div class="resize-handle resize-nw" data-edge="nw"></div>
  `;

  win.el = el;
  const body = el.querySelector('[data-role="body"]');
  const titlebar = el.querySelector('[data-testid="window-titlebar"]');

  el.addEventListener('pointerdown', () => focusOuterWindow(id));

  // Smooth drag + left/right half-screen snap
  titlebar.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    focusOuterWindow(id);
    const s = lastScale || 1;
    const ox = win.x, oy = win.y;
    const sx = e.clientX, sy = e.clientY;
    let snapSide = null;
    const move = (ev) => {
      const dx = (ev.clientX - sx) / s;
      const dy = (ev.clientY - sy) / s;
      if (win.state === 'maximized' && Math.hypot(dx, dy) > 6) {
        win.state = 'normal';
        win.w = win.restoreRect.w;
        win.h = win.restoreRect.h;
      }
      win.x = ox + dx;
      win.y = oy + dy;
      clampOuterRect(win);
      const { w: aw, h: ah } = getOuterAreaSize();
      const lx = ev.clientX / s;
      if (lx <= 14) {
        snapSide = 'left';
        snapGhost.style.cssText = `display:block;left:0;top:0;width:${Math.floor(aw / 2)}px;height:${ah}px`;
      } else if (lx >= aw - 14) {
        snapSide = 'right';
        snapGhost.style.cssText = `display:block;left:${Math.floor(aw / 2)}px;top:0;width:${aw - Math.floor(aw / 2)}px;height:${ah}px`;
      } else {
        snapSide = null;
        snapGhost.style.display = 'none';
      }
      syncOuterZ();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      snapGhost.style.display = 'none';
      if (snapSide) {
        const { w: aw, h: ah } = getOuterAreaSize();
        win.restoreRect = { x: ox, y: oy, w: win.w, h: win.h };
        win.state = 'normal';
        win.x = snapSide === 'left' ? 0 : Math.floor(aw / 2);
        win.y = 0;
        win.w = snapSide === 'left' ? Math.floor(aw / 2) : (aw - Math.floor(aw / 2));
        win.h = ah;
        syncOuterZ();
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  });

  titlebar.addEventListener('dblclick', (e) => {
    if (e.target.closest('button')) return;
    toggleMaximizeOuter(win);
  });

  el.querySelectorAll('.resize-handle').forEach((rh) => {
    rh.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      focusOuterWindow(id);
      const edge = rh.getAttribute('data-edge');
      const s = lastScale || 1;
      const sx = e.clientX, sy = e.clientY;
      const ox = win.x, oy = win.y, ow = win.w, oh = win.h;
      const move = (ev) => {
        const dx = (ev.clientX - sx) / s;
        const dy = (ev.clientY - sy) / s;
        win.state = 'normal';
        let nx = ox, ny = oy, nw = ow, nh = oh;
        if (edge.includes('e')) nw = ow + dx;
        if (edge.includes('s')) nh = oh + dy;
        if (edge.includes('w')) { nx = ox + dx; nw = ow - dx; }
        if (edge.includes('n')) { ny = oy + dy; nh = oh - dy; }
        if (nw >= 300) { win.x = nx; win.w = nw; }
        if (nh >= 200) { win.y = ny; win.h = nh; }
        clampOuterRect(win);
        syncOuterZ();
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });
  });

  el.querySelector('[data-testid="window-minimize"]').addEventListener('click', (e) => {
    e.stopPropagation();
    win.prevState = win.state;
    win.state = 'minimized';
    if (focusedWinId === id) {
      const next = [...outerWins].reverse().find((x) => x.state !== 'minimized');
      focusedWinId = next ? next.id : null;
    }
    syncOuterZ();
    syncOuterTaskbar();
    reportOuterWindows();
  });
  el.querySelector('[data-testid="window-maximize"]').addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMaximizeOuter(win);
  });
  el.querySelector('[data-testid="window-close"]').addEventListener('click', async (e) => {
    e.stopPropagation();
    await closeOuterWindow(id);
  });

  // Mount app body
  if (appId === 'files') win.ctrl = mountOuterFiles(body, win, env);
  else if (appId === 'spreadsheet') win.ctrl = mountSpreadsheet(body, win, env);
  else if (appId === 'editor') win.ctrl = mountEditor(body, 'outer', id, meta, env);
  else if (appId === 'tasks') win.ctrl = mountTasksManager(body, 'outer', id, env);
  else if (appId === 'settings') win.ctrl = mountSettings(body, win, env);
  else if (appId === 'browser') win.ctrl = mountBrowser(body, win, env);
  else if (appId === 'help') win.ctrl = mountHelp(body);
  else if (appId === 'subsystem') win.ctrl = mountSubsystemView(body, meta.childSysId, env);
  else if (appId === 'projection') {
    const banner = document.createElement('div');
    banner.className = 'proj-frozen-banner';
    banner.style.display = 'none';
    banner.textContent = '源系统或祖先已暂停 — 外框仍可拖动/缩放/关闭，应用内容已冻结';
    const inner = document.createElement('div');
    inner.style.flex = '1';
    inner.style.minHeight = '0';
    inner.style.display = 'flex';
    inner.style.flexDirection = 'column';
    body.appendChild(banner);
    body.appendChild(inner);
    if (meta.sourceAppId === 'player') {
      const pCtrl = mountPlayerUI(inner, {
        sysId: 'outer',
        windowId: id,
        isProjection: true,
        sendTimeline: (p) => window.osBridge.proj.input(meta.projId, 'player_timeline', p),
        sendScene: (p) => window.osBridge.proj.input(meta.projId, 'player_scene', p),
        onOpenFilePicker: async () => {
          const path = await env.pickSceneFile(meta.sourceSystemId);
          if (path) window.osBridge.proj.input(meta.projId, 'player_timeline', { type: 'open_scene', path });
        },
      });
      win.ctrl = { kind: 'projection', meta, banner, innerCtrl: pCtrl, destroy: () => { if (pCtrl && pCtrl.destroy) pCtrl.destroy(); } };
    } else {
      const cCtrl = mountChartsUI(inner, {
        sysId: 'outer',
        windowId: id,
        isProjection: true,
        sendRecv: (p) => window.osBridge.proj.input(meta.projId, 'chart_recv', p),
        sendRender: (p) => window.osBridge.proj.input(meta.projId, 'chart_render', p),
      });
      win.ctrl = { kind: 'projection', meta, banner, innerCtrl: cCtrl };
    }
  }

  outerWindowsEl.appendChild(el);
  outerWins.push(win);
  focusOuterWindow(id);
  startOpen = false;
  syncDrawers();
  return win;
}

function toggleMaximizeOuter(win) {
  const { w: aw, h: ah } = getOuterAreaSize();
  if (win.state === 'maximized') {
    win.state = 'normal';
    Object.assign(win, win.restoreRect);
    clampOuterRect(win);
  } else {
    if (win.state === 'normal') win.restoreRect = { x: win.x, y: win.y, w: win.w, h: win.h };
    win.state = 'maximized';
    win.x = 0; win.y = 0; win.w = aw; win.h = ah;
  }
  syncOuterZ();
  reportOuterWindows();
}

async function closeOuterWindow(id, force = false) {
  const idx = outerWins.findIndex((w) => w.id === id);
  if (idx < 0) return;
  const win = outerWins[idx];
  if (!force) {
    if (win.ctrl && win.ctrl.beforeClose) {
      const ok = await win.ctrl.beforeClose();
      if (!ok) return;
    }
    if (win.appId === 'subsystem' && win.meta && win.meta.childSysId) {
      const ok = await env.confirmStop(win.meta.childSysId);
      if (!ok) return;
      await window.osBridge.sys.stop(win.meta.childSysId);
    }
    if (win.appId === 'projection' && win.meta && win.meta.projId) {
      await window.osBridge.proj.close(win.meta.projId);
    }
  }
  if (win.ctrl && win.ctrl.destroy) win.ctrl.destroy();
  win.el.remove();
  outerWins.splice(idx, 1);
  if (focusedWinId === id) {
    const next = [...outerWins].reverse().find((x) => x.state !== 'minimized');
    focusedWinId = next ? next.id : null;
  }
  syncOuterZ();
  syncOuterTaskbar();
  reportOuterWindows();
}

// ---- Outer Desktop Chrome ----
function renderOuterDesktopStatic() {
  outerIcons.innerHTML = OUTER_DESKTOP_APPS.map((a) => `
    <div class="desktop-icon" data-testid="desktop-icon" data-system-id="outer" data-app-id="${a.appId}">
      <div class="icon-art">${icon(a.appId === 'subsystem_new' ? 'subsystem' : a.appId, 34)}</div>
      <div class="icon-label">${esc(a.title)}</div>
    </div>
  `).join('');

  outerIcons.querySelectorAll('.desktop-icon').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      outerIcons.querySelectorAll('.desktop-icon').forEach((x) => x.classList.remove('selected'));
      el.classList.add('selected');
    });
    el.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      const aid = el.getAttribute('data-app-id');
      if (aid === 'subsystem_new') env.createSubsystem('outer');
      else openOuterWindow(aid);
    });
  });

  startBtn.innerHTML = `${icon('logo', 18)}<span>开始</span>`;
  widgetsBtn.innerHTML = `${icon('widgetTray', 16)}<span>小组件</span>`;
  notifBtn.innerHTML = `${icon('bell', 16)}<span class="tb-badge-dot" id="notif-dot" style="display:none">0</span>`;

  pinnedEl.innerHTML = ['files', 'spreadsheet', 'browser', 'tasks'].map((aid) => `
    <button class="tb-pin" data-pin="${aid}" title="${esc(defaultOuterTitle(aid))}">${icon(aid, 20)}</button>
  `).join('');
  pinnedEl.querySelectorAll('.tb-pin').forEach((b) => {
    b.addEventListener('click', () => openOuterWindow(b.getAttribute('data-pin')));
  });

  startMenu.innerHTML = `
    <input class="start-search" placeholder="搜索应用…" />
    <div class="start-grid" id="outer-start-grid">
      ${OUTER_START_APPS.map(([aid, lbl, tid]) => `
        <button class="start-item" data-testid="${tid}" data-system-id="outer" data-app-id="${aid}">
          ${icon(aid, 22)}<span>${lbl}</span>
        </button>
      `).join('')}
      <button class="start-item" data-testid="system-new" data-system-id="outer" data-role="sm-new-sub">
        ${icon('subsystem', 22)}<span>新建子系统</span>
      </button>
      <button class="start-item" data-role="sm-help">
        ${icon('help', 22)}<span>操作说明</span>
      </button>
    </div>
    <div class="start-footer"><span>Nested OS · 层域操作系统</span><span>L0 根系统</span></div>
  `;

  const searchInp = startMenu.querySelector('.start-search');
  searchInp.addEventListener('input', () => {
    const q = searchInp.value.trim().toLowerCase();
    startMenu.querySelectorAll('.start-item').forEach((b) => {
      b.style.display = b.textContent.toLowerCase().includes(q) ? 'flex' : 'none';
    });
  });
  searchInp.addEventListener('keydown', (e) => e.stopPropagation());

  startMenu.querySelectorAll('[data-app-id]').forEach((b) => {
    b.addEventListener('click', () => {
      const aid = b.getAttribute('data-app-id');
      if (aid === 'widgets') { widgetsOpen = true; notifOpen = false; startOpen = false; syncDrawers(); }
      else openOuterWindow(aid);
    });
  });
  startMenu.querySelector('[data-role="sm-new-sub"]').addEventListener('click', () => {
    startOpen = false; syncDrawers(); env.createSubsystem('outer');
  });
  startMenu.querySelector('[data-role="sm-help"]').addEventListener('click', () => openOuterWindow('help'));

  startBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    startOpen = !startOpen;
    widgetsOpen = false; notifOpen = false;
    syncDrawers();
  });
  widgetsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    widgetsOpen = !widgetsOpen;
    notifOpen = false; startOpen = false;
    syncDrawers();
  });
  notifBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    notifOpen = !notifOpen;
    widgetsOpen = false; startOpen = false;
    syncDrawers();
  });

  // Desktop blank area click & right-click context menu
  outerArea.addEventListener('click', (e) => {
    if (e.target === outerArea || e.target === outerIcons) {
      outerIcons.querySelectorAll('.desktop-icon').forEach((x) => x.classList.remove('selected'));
      startOpen = false; widgetsOpen = false; notifOpen = false;
      syncDrawers();
      closeMenus();
    }
  });
  outerArea.addEventListener('contextmenu', (e) => {
    if (e.target !== outerArea && e.target !== outerIcons) return;
    e.preventDefault();
    showContextMenu(e.clientX, e.clientY, [
      { label: '新建子系统', action: () => env.createSubsystem('outer') },
      { label: '打开文件管理器', action: () => openOuterWindow('files') },
      { label: '打开电子表格', action: () => openOuterWindow('spreadsheet') },
      { label: '打开浏览器', action: () => openOuterWindow('browser') },
      '-',
      { label: '个性化设置', action: () => openOuterWindow('settings') },
      { label: '操作说明', action: () => openOuterWindow('help') },
    ]);
  });

  // Global Escape closes menus/popups cleanly
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      cancelFileDrag();
      closeMenus();
      if (startOpen || widgetsOpen || notifOpen) {
        startOpen = false; widgetsOpen = false; notifOpen = false;
        syncDrawers();
      }
    }
  });
  window.addEventListener('click', (e) => {
    if (!e.target.closest('.context-menu')) closeMenus();
  });
}

function syncDrawers() {
  startMenu.style.display = startOpen ? 'flex' : 'none';
  if (startOpen) {
    const si = startMenu.querySelector('.start-search');
    if (si) {
      si.value = '';
      startMenu.querySelectorAll('.start-item').forEach((b) => { b.style.display = 'flex'; });
    }
  }
  startBtn.classList.toggle('active', startOpen);
  widgetsDrawer.style.display = widgetsOpen ? 'flex' : 'none';
  widgetsBtn.classList.toggle('active', widgetsOpen);
  notifDrawer.style.display = notifOpen ? 'flex' : 'none';
  notifBtn.classList.toggle('active', notifOpen);
}

function syncOuterTaskbar() {
  tbWinsEl.innerHTML = outerWins.map((w) => `
    <button class="tb-item ${focusedWinId === w.id ? 'focused' : ''} ${w.state === 'minimized' ? 'minimized' : ''}"
            data-testid="taskbar-item" data-system-id="outer" data-window-id="${w.id}">
      ${icon(w.appId === 'projection' ? (w.meta.sourceAppId || 'projection') : w.appId, 15)}
      <span class="tb-item-title">${esc(w.title)}</span>
    </button>
  `).join('');
  tbWinsEl.querySelectorAll('.tb-item').forEach((b) => {
    b.addEventListener('click', () => {
      const id = b.getAttribute('data-window-id');
      const w = outerWins.find((x) => x.id === id);
      if (!w) return;
      if (focusedWinId === id && w.state !== 'minimized') {
        w.prevState = w.state;
        w.state = 'minimized';
        const next = [...outerWins].reverse().find((x) => x.state !== 'minimized');
        focusedWinId = next ? next.id : null;
        syncOuterZ();
        syncOuterTaskbar();
        reportOuterWindows();
      } else {
        focusOuterWindow(id);
      }
    });
  });
}

function updateClock() {
  const now = new Date();
  const time = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  const date = now.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
  clockEl.innerHTML = `<div>${time}</div><div class="tb-clock-date">${date}</div>`;
}

// ---- Apply Incoming OS State ----
const widgetsCtrl = mountWidgetsDrawer(widgetsDrawer, env);
const notifCtrl = mountNotifDrawer(notifDrawer, env);
let prevNotifCount = 0;

function applyState(payload) {
  if (!payload) return;
  osState = payload;

  // Cache any newly received immutable .scene JSON payloads
  if (payload.newScenes) {
    for (const [h, json] of Object.entries(payload.newScenes)) {
      sceneCache.set(h, json);
    }
  }

  // Handle cross-layer UI events (projection open/close/focus, subtree stopped)
  for (const ev of payload.uiEvents || []) {
    if (ev.type === 'open_projection') {
      const p = ev.proj;
      if (p.targetSystemId === 'outer') {
        openOuterWindow('projection', {
          fixedId: p.targetWindowId,
          projId: p.projId,
          sourceSystemId: p.sourceSystemId,
          sourceWindowId: p.sourceWindowId,
          sourceAppId: p.sourceAppId,
          title: p.title,
        });
      } else {
        window.osBridge.wm.msg(p.targetSystemId, {
          type: 'open_window',
          appId: 'projection',
          title: p.title,
          meta: {
            projId: p.projId,
            sourceSystemId: p.sourceSystemId,
            sourceWindowId: p.sourceWindowId,
            sourceAppId: p.sourceAppId,
          },
        });
      }
    } else if (ev.type === 'focus_projection') {
      const p = ev.proj;
      if (p.targetSystemId === 'outer') focusOuterWindow(p.targetWindowId);
    } else if (ev.type === 'close_projection') {
      const p = ev.proj;
      if (p.targetSystemId === 'outer') closeOuterWindow(p.targetWindowId, true);
      else {
        const ts = osState.systems.find((s) => s.id === p.targetSystemId);
        if (ts && ts.wm) {
          const pw = (ts.wm.windows || []).find((w) => w.appId === 'projection' && w.meta && w.meta.projId === p.projId);
          if (pw) window.osBridge.wm.msg(p.targetSystemId, { type: 'close_window', winId: pw.id });
        }
      }
      const reasonMap = {
        source_closed: `源窗口（${p.sourceSystemId}）已关闭，投送已自动结束`,
        subtree_stopped: `源子树（${p.sourceSystemId}）已停止，投送已自动结束`,
        source_restarted: `源系统（${p.sourceSystemId}）已重启，投送已自动结束`,
        snapshot_restored: `快照恢复后源窗口（${p.sourceSystemId}）不再存在，投送已结束`,
      };
      if (ev.reason && reasonMap[ev.reason]) {
        toast('投送已结束', reasonMap[ev.reason]);
      }
    } else if (ev.type === 'subtree_stopped') {
      const deadSet = new Set(ev.ids || []);
      for (const w of [...outerWins]) {
        if (w.appId === 'subsystem' && w.meta && deadSet.has(w.meta.childSysId)) {
          closeOuterWindow(w.id, true);
        }
      }
    }
  }

  // Apply Root Settings (wallpaper, accent, scale, systemName)
  const st = payload.outer.settings;
  outerDesktop.style.backgroundImage = `url('../../assets/wallpapers/${st.wallpaper || 'outer-dawn.png'}')`;
  const smFooter = startMenu.querySelector('.start-footer span');
  if (smFooter && st.systemName) smFooter.textContent = `${st.systemName} · Nested OS`;
  document.documentElement.style.setProperty('--accent', st.accent || '#3B6CF6');
  document.documentElement.style.setProperty('--accent-soft', hexToRgba(st.accent || '#3B6CF6', 0.16));
  document.documentElement.style.setProperty('--accent-hover', darkenHex(st.accent || '#3B6CF6', 0.86));
  const sc = Number(st.scale) || 1.0;
  if (Math.abs(sc - lastScale) > 0.001) {
    lastScale = sc;
    outerDesktop.style.width = `${(100 / sc).toFixed(4)}%`;
    outerDesktop.style.height = `${(100 / sc).toFixed(4)}%`;
    outerDesktop.style.transform = sc === 1 ? 'none' : `scale(${sc})`;
    const { w: aw, h: ah } = getOuterAreaSize();
    outerWins.forEach((w) => {
      if (w.state === 'maximized') {
        w.x = 0; w.y = 0; w.w = aw; w.h = ah;
      } else {
        clampOuterRect(w);
      }
    });
    syncOuterZ();
  }

  // Notification badge & fresh toast
  const notifs = payload.outer.notifications || [];
  const dot = document.getElementById('notif-dot');
  if (dot) {
    dot.style.display = notifs.length ? 'flex' : 'none';
    dot.textContent = String(Math.min(99, notifs.length));
  }
  if (notifs.length > prevNotifCount && prevNotifCount > 0) {
    toast(notifs[0].title, notifs[0].body);
  }
  prevNotifCount = notifs.length;

  widgetsCtrl.update(payload);
  notifCtrl.update(payload);

  // Update all live outer windows
  for (const w of outerWins) {
    if (!w.ctrl) continue;
    if (w.appId === 'projection') {
      const pm = w.ctrl.meta;
      const srcSys = payload.systems.find((s) => s.id === pm.sourceSystemId);
      const frozen = !srcSys || srcSys.effectivelyPaused || srcSys.status !== 'running';
      w.ctrl.banner.style.display = frozen ? 'block' : 'none';
      if (srcSys) {
        if (pm.sourceAppId === 'player') {
          const ps = srcSys.players && srcSys.players[pm.sourceWindowId];
          const fx = srcSys.fx && srcSys.fx[pm.sourceWindowId];
          const h = srcSys.sceneHashes && srcSys.sceneHashes[pm.sourceWindowId];
          w.ctrl.innerCtrl.update(ps, fx, h, h ? sceneCache.get(h) : null, frozen);
        } else {
          w.ctrl.innerCtrl.update(srcSys.charts && srcSys.charts[pm.sourceWindowId], payload.outer.openWorkbooks, frozen);
        }
      }
    } else if (w.appId === 'subsystem') {
      w.ctrl.update(payload, sceneCache);
    } else if (w.ctrl.update) {
      w.ctrl.update(payload);
    }
  }

  if (!readyResolved) {
    readyResolved = true;
    readyResolveFn();
  }
}

function hexToRgba(hex, a) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16) || 59;
  const g = parseInt(h.slice(2, 4), 16) || 108;
  const b = parseInt(h.slice(4, 6), 16) || 246;
  return `rgba(${r},${g},${b},${a})`;
}

function darkenHex(hex, factor = 0.86) {
  const h = String(hex || '#3B6CF6').replace('#', '');
  const r = Math.max(0, Math.min(255, Math.round((parseInt(h.slice(0, 2), 16) || 59) * factor)));
  const g = Math.max(0, Math.min(255, Math.round((parseInt(h.slice(2, 4), 16) || 108) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((parseInt(h.slice(4, 6), 16) || 246) * factor)));
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

// ---- Boot & window.bench API (Appendix) ----
renderOuterDesktopStatic();
updateClock();
setInterval(updateClock, 1000);

window.osBridge.onState(applyState);
window.osBridge.onBrowserTabs((tabs) => {
  outerWins.filter((w) => w.appId === 'browser' && w.ctrl && w.ctrl.renderTabs).forEach((w) => w.ctrl.renderTabs(tabs));
});
window.osBridge.onBrowserFrame((frame) => {
  outerWins.filter((w) => w.appId === 'browser' && w.ctrl && w.ctrl.handleFrame).forEach((w) => w.ctrl.handleFrame(frame));
});
window.osBridge.onBrowserOpenTabEvent((ev) => {
  const w = outerWins.find((x) => x.id === ev.windowId && x.appId === 'browser');
  if (w && w.ctrl && w.ctrl.selectTab) w.ctrl.selectTab(ev.tabId);
});

document.addEventListener('copy', () => {
  const active = document.activeElement;
  const inSub = active && active.closest && active.closest('[data-testid="app-window"][data-system-id]:not([data-system-id="outer"])');
  if (inSub) return;
  if (active && active.closest && active.closest('[data-app-id="spreadsheet"]') && active.tagName !== 'INPUT' && active.tagName !== 'TEXTAREA') return;
  let txt = '';
  if (active && (active.tagName === 'TEXTAREA' || (active.tagName === 'INPUT' && active.type !== 'password'))) {
    const start = active.selectionStart;
    const end = active.selectionEnd;
    if (typeof start === 'number' && typeof end === 'number' && end > start) {
      txt = active.value.slice(start, end);
    }
  } else {
    const sel = window.getSelection();
    txt = sel ? sel.toString() : '';
  }
  if (txt) window.osBridge.outer.pushClipboard(txt, 'text');
});

window.addEventListener('resize', () => {
  outerWins.forEach((w) => {
    if (w.state === 'maximized') {
      const { w: aw, h: ah } = getOuterAreaSize();
      w.x = 0; w.y = 0; w.w = aw; w.h = ah;
    } else {
      clampOuterRect(w);
    }
  });
  syncOuterZ();
});

window.bench = {
  version: 1,
  ready: () => readyPromise,
  reset: async () => {
    for (const w of [...outerWins]) {
      await closeOuterWindow(w.id, true);
    }
    sceneCache.clear();
    nextOuterWinNum = 1;
    focusedWinId = null;
    startOpen = false;
    widgetsOpen = false;
    notifOpen = false;
    prevNotifCount = 0;
    syncDrawers();
    const res = await window.osBridge.reset();
    if (res && res.state) applyState(res.state);
    reportOuterWindows();
    return { ok: true };
  },
  inspect: () => window.osBridge.inspect(),
};

window.osBridge.init().then((initData) => {
  if (initData && initData.state) applyState(initData.state);
  reportOuterWindows();
});
