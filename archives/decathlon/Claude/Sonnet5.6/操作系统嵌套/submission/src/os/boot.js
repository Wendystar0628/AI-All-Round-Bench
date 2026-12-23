// 根系统启动：装配文件系统、内核、显示设备与桌面，驱动逻辑步，并提供 window.bench。
import { FileSystem } from './fs.js';
import { Nodes } from './nodes.js';
import { Kernel, STEP_MS, DEFAULT_CONFIG } from './kernel.js';
import { Services } from './services.js';
import { Display } from '../display/display.js';
import { loadFactory, installFactory, FACTORY_VERSION } from './factory.js';
import { WindowManager } from '../desktop/wm.js';
import { Shell } from '../desktop/shell.js';
import { InputRouter } from '../desktop/input.js';
import { createBench } from './bench.js';

export const DEFAULT_SETTINGS = { name: '根系统', wallpaper: 'dawn', accent: '#149c86', scale: 1 };

function createBus() {
  const map = new Map();
  return {
    on(ev, fn) { if (!map.has(ev)) map.set(ev, new Set()); map.get(ev).add(fn); return () => map.get(ev)?.delete(fn); },
    emit(ev, ...args) { for (const fn of [...(map.get(ev) || [])]) { try { fn(...args); } catch (e) { console.error(e); } } },
  };
}

const os = {
  bus: createBus(),
  settings: { ...DEFAULT_SETTINGS },
  factory: null,
  notifications: [],
  unread: 0,
  dnd: false,
  docs: new Set(), // 打开中的工作簿
};
window.os = os;

os.documents = () => [...os.docs];

os.notify = (title, text, level = 'info') => {
  const n = { title, text: text || '', level, at: os.kernel ? os.kernel.now : Date.now() };
  os.notifications.unshift(n);
  if (os.notifications.length > 50) os.notifications.pop();
  os.unread += 1;
  os.bus.emit('notify', n);
};

let saveTimer = null;
let storageReady = false;
os.scheduleSave = () => {
  if (!storageReady || saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; os.saveNow(); }, 600);
};
os.saveNow = async () => {
  if (!storageReady) return;
  await window.host.storeWrite('fs.json', os.fs.serialize());
  await window.host.storeWrite('settings.json', JSON.stringify({ settings: os.settings, config: os.kernel.config, version: FACTORY_VERSION }));
};

os.saveSettings = () => { os.applySettings(); os.scheduleSave(); };

os.applySettings = () => {
  const s = os.settings;
  document.documentElement.style.setProperty('--accent', s.accent);
  window.host.setZoom(s.scale);
  os.bus.emit('settings');
};

function freshFileSystem() {
  os.fs = new FileSystem(os.kernel.config.storage, () => os.kernel.now);
  os.fs.onChange = (p) => { os.bus.emit('fs', p); os.scheduleSave(); };
}

async function load() {
  const [fsText, settingsText] = await Promise.all([window.host.storeRead('fs.json'), window.host.storeRead('settings.json')]);
  let stored = null;
  try { stored = settingsText ? JSON.parse(settingsText) : null; } catch { stored = null; }
  if (stored) {
    Object.assign(os.settings, stored.settings || {});
    Object.assign(os.kernel.config, stored.config || {});
  }
  freshFileSystem();
  let loaded = false;
  if (fsText && stored && stored.version === FACTORY_VERSION) {
    try { os.fs.load(fsText); loaded = os.fs.isFile('/System/compiler.ns'); } catch (e) { console.error(e); }
  }
  if (!loaded) {
    freshFileSystem();
    installFactory(os, os.factory);
  }
}

// ———————————————— 逻辑步 ————————————————
let timer = null;
let nextAt = 0;
function tickOnce() {
  try {
    os.kernel.tick();
    os.display.flush();
    os.shell.tick();
    os.bus.emit('tick');
  } catch (e) {
    console.error(e);
  }
}
function loop() {
  tickOnce();
  nextAt += STEP_MS;
  const now = performance.now();
  // 落后太多时放弃追赶（系统时间按逻辑步推进，不跳变）
  if (now - nextAt > 100) nextAt = now;
  timer = setTimeout(loop, Math.max(0, nextAt - now));
}
os.startClock = () => { if (!timer) { nextAt = performance.now(); timer = setTimeout(loop, 0); } };
os.stopClock = () => { clearTimeout(timer); timer = null; };

// 恢复到出厂状态（供录制与测试使用）
os.reset = async () => {
  os.stopClock();
  storageReady = false;
  clearTimeout(saveTimer);
  saveTimer = null;
  os.input.reset();
  os.wm.closeAll();
  os.services.reset();
  Object.assign(os.settings, DEFAULT_SETTINGS);
  Object.assign(os.kernel.config, DEFAULT_CONFIG);
  os.kernel.reset();
  os.nodes.reset();
  os.notifications = [];
  os.unread = 0;
  os.dnd = false;
  os.docs.clear();
  freshFileSystem();
  installFactory(os, os.factory);
  os.kernel.loadCompiler();
  os.applySettings();
  os.shell.reset();
  storageReady = true;
  await os.saveNow();
  os.display.invalidate();
  os.startClock();
  return true;
};

async function main() {
  os.nodes = new Nodes();
  os.display = new Display();
  os.display.nodes = os.nodes;
  os.kernel = new Kernel(os);
  os.services = new Services(os);
  os.factory = await loadFactory();
  await load();
  os.kernel.loadCompiler();
  os.wm = new WindowManager(os, document.getElementById('windows'));
  os.shell = new Shell(os, document.getElementById('desktop'));
  os.input = new InputRouter(os);
  os.applySettings();
  storageReady = true;
  window.bench = createBench(os);
  window.addEventListener('beforeunload', () => { if (saveTimer) os.saveNow(); });
  os.startClock();
  document.body.classList.add('ready');
  os.scheduleSave();
}

main().catch((e) => {
  console.error(e);
  const d = document.createElement('div');
  d.className = 'boot-error';
  d.textContent = '根系统启动失败: ' + e.message + '\n' + (e.stack || '');
  document.body.append(d);
});
