/* 启动：载入镜像与持久数据，建立根系统、显示设备与桌面，驱动逻辑步，提供 window.bench。*/
(function (G) {
'use strict';
const NS = G.NS, { Root, Disk, TICK } = G.NOSRoot, { Display } = G.NOSDisplay, { Desktop } = G.NOSDesktop;
const IMAGE_DIRS = ['/System', '/Apps', '/Lib', '/Programs', '/Demo', '/Docs'];
let CTX = null, loopTimer = null, saveTimer = null, readyFlag = false;

function seedDisk(disk, image, whole) {
  const now = Date.now(); for (const p in image) { if (!whole && !IMAGE_DIRS.some((d) => p.startsWith(d + '/'))) continue; disk.put(p, image[p], now); }
  for (const d of ['/Documents', '/Downloads', '/Trash', '/Snapshots', '/Flights', '/Desktop']) disk.mkdir(d, 0);
}
function imageStamp(image) { let s = ''; for (const k of Object.keys(image).sort()) s += k + ':' + image[k].length + ':' + NS.hashStr(image[k]) + ';'; return NS.hashStr(s); }

async function start(fresh) {
  const info = await G.nosHost.info(); const image = await G.nosHost.image();
  const root = new Root({ budget: 1000000 }); root.wallBase = Date.now() - 8 * 3600 * 1000 + (Date.now() % 7200000); root.wallBase = Date.now();
  let settings = null, savedDisk = null, stamp = imageStamp(image);
  if (!fresh) {
    const a = await G.nosHost.readData('rootfs.json'); const b = await G.nosHost.readData('settings.json');
    try { if (a) savedDisk = JSON.parse(a); if (b) settings = JSON.parse(b); } catch (e) { savedDisk = null; }
  }
  if (savedDisk && savedDisk.stamp === stamp) { const d = Disk.fromJSON(savedDisk.disk); root.dev.disk = d; root.disk = d; d.quota = 256 * 1024 * 1024; for (const k of ['/Documents', '/Downloads', '/Trash', '/Snapshots', '/Flights']) d.mkdir(k, 0); }
  else { if (savedDisk) { const d = Disk.fromJSON(savedDisk.disk); root.dev.disk = d; root.disk = d; d.quota = 256 * 1024 * 1024; } seedDisk(root.disk, image, !savedDisk); if (savedDisk) { /* 保留用户内容，更新系统文件 */ } }
  const el = document.getElementById('desktop'); el.textContent = '';
  const display = new Display(root); const desk = new Desktop(el, root, display);
  Object.assign(desk.settings, settings || {});
  const ctx = { info, image, root, display, desk, stamp, tickCount: 0 }; CTX = ctx; G.NOS = ctx;
  desk.save = () => saveSettings(ctx); root.fsChanged = () => scheduleSave(ctx);
  display.sendEvent = (sys, sid, ev) => routeDeviceEvent(ctx, sys, sid, ev);
  ctx.scene3d = new G.NOSScene3D.Scene3DManager(display); ctx.frameHooks = [() => ctx.scene3d.tick()];
  G.NOSApps.register(ctx);
  desk.applySettings();
  root.disk.del('/System/tree.json'); root.disk.del('/System/Kernels');
  root.fsChanged();
  return ctx;
}
function routeDeviceEvent(ctx, sys, sid, ev) { // 来自显示设备里真实输入控件的事件 → 送到拥有该画面的进程
  const root = ctx.root; let to = 'wm'; let msg;
  if (sid && sid !== 'frame' && /^p\d+/.test(sid)) { to = parseInt(sid.slice(1), 10); msg = { t: 'ev', ev }; } else msg = { t: 'in', ev };
  if (sys === 'outer') return; root.pushInput(sys, to, msg, ev.k === 'text' ? 'text:' + ev.id : null);
}
function scheduleSave(ctx) { if (saveTimer) return; saveTimer = setTimeout(() => { saveTimer = null; saveRoot(ctx); }, 1500); }
async function saveRoot(ctx) { try { await G.nosHost.writeData('rootfs.json', JSON.stringify({ stamp: ctx.stamp, disk: ctx.root.disk.toJSON() })); } catch (e) { console.error(e); } }
async function saveSettings(ctx) { try { await G.nosHost.writeData('settings.json', JSON.stringify(ctx.desk.settings)); } catch (e) { } }

function startLoop() {
  let last = performance.now(), acc = 0;
  loopTimer = setInterval(() => {
    const ctx = CTX; if (!ctx) return; const now = performance.now(); acc += Math.min(now - last, 200); last = now;
    let n = 0; while (acc >= TICK && n < 5) { ctx.root.step(); acc -= TICK; n++; ctx.tickCount++; }
    if (n === 0) return; if (acc > TICK * 5) acc = 0;
    ctx.display.tick(); if (ctx.tickCount % 20 === 0) { ctx.desk.tickClock(); }
    if (ctx.frameHooks) for (const f of ctx.frameHooks) f();
  }, 6);
}

// ---------------------------------------------------------------- 自动化接口（题面附录）
const bench = {
  version: 1,
  async ready() { while (!readyFlag) await new Promise((r) => setTimeout(r, 30)); await new Promise((r) => requestAnimationFrame(() => r())); return true; },
  async reset() {
    readyFlag = false; if (CTX) { try { for (const w of CTX.desk.windows.slice()) { try { w.app && w.app.destroy && w.app.destroy(); } catch (e) { } } for (const id of Array.from(CTX.root.kids.keys())) CTX.root.closeChild(id); } catch (e) { } }
    NS.devs.clear(); await G.nosHost.deleteData('rootfs.json'); await G.nosHost.deleteData('settings.json'); if (G.NOSApps && G.NOSApps.resetHooks) G.NOSApps.resetHooks();
    await start(true); readyFlag = true; await new Promise((r) => requestAnimationFrame(() => r())); return true;
  },
  async inspect() { return G.NOSInspect ? G.NOSInspect(CTX) : {}; }
};
G.bench = bench;

(async function main() {
  try {
    await start(false); startLoop(); readyFlag = true;
    const b = document.getElementById('boot'); if (b) { setTimeout(() => b.classList.add('gone'), 250); setTimeout(() => b.remove(), 900); }
  } catch (e) { console.error(e); const s = document.getElementById('boot-s'); if (s) s.textContent = '启动失败：' + e.message; }
})();
})(window);
