// Electron 主进程：创建主窗口、保存根系统文件到数据目录、处理本机导入导出。系统逻辑不在这里。
import { app, BrowserWindow, ipcMain, dialog, session, shell } from 'electron';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createHash } from 'node:crypto';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..', '..');
const arg = n => { const a = process.argv, i = a.findIndex(x => x === '--' + n || x.startsWith('--' + n + '=')); if (i < 0) return null; return a[i].includes('=') ? a[i].slice(n.length + 3) : a[i + 1]; };
const dataDir = path.resolve(arg('data-dir') || path.join(app.getPath('appData'), 'NestedOS')); fs.mkdirSync(dataDir, { recursive: true });
app.setPath('userData', path.join(dataDir, 'chromium'));
const W = +arg('width') || 0, H = +arg('height') || 0;
// 主窗口被完全盖住时仍须运行与绘制
for (const s of ['disable-renderer-backgrounding', 'disable-backgrounding-occluded-windows', 'disable-background-timer-throttling']) app.commandLine.appendSwitch(s);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,IntensiveWakeUpThrottling'); app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); app.commandLine.appendSwitch('force_high_performance_gpu');
if (W && H && !process.argv.some(a => a.startsWith('--force-device-scale-factor'))) app.commandLine.appendSwitch('force-device-scale-factor', '1');

// ---------- 根系统文件：每个文件对应数据目录里的一个文件
const fsDir = path.join(dataDir, 'fs'), enc = p => p.split('/').map(s => encodeURIComponent(s).replace(/\*/g, '%2A').replace(/\.$/, '%2E')).join('/'), dec = p => p.split('/').map(decodeURIComponent).join('/');
const presetText = () => fs.readFileSync(path.join(ROOT, 'dist', 'preset.json'), 'utf8');
function readTree() { const out = {}; const walk = (d, rel) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = rel + '/' + e.name; if (e.isDirectory()) { out[dec(r) + '/'] = ''; walk(path.join(d, e.name), r); } else out[dec(r)] = fs.readFileSync(path.join(d, e.name), 'utf8'); } }; walk(fsDir, ''); return out; }
function applyFile(k, v) {
  const f = path.join(fsDir, enc(k)); if (!path.resolve(f).startsWith(fsDir)) return;
  try { if (v === null) fs.rmSync(f, { recursive: k.endsWith('/'), force: true }); else if (k.endsWith('/')) fs.mkdirSync(f, { recursive: true }); else { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, v); } } catch (e) { console.error('写入失败', k, e.message); }
}
function loadFiles() {
  const text = presetText(), mark = createHash('md5').update(text).digest('hex'), markFile = path.join(dataDir, 'preset.version'), preset = JSON.parse(text); let files = {};
  const have = fs.existsSync(markFile) ? fs.readFileSync(markFile, 'utf8') : '';
  if (!have) { fs.rmSync(fsDir, { recursive: true, force: true }); files = preset; for (const [k, v] of Object.entries(files)) applyFile(k, v); }
  else { files = readTree(); if (have !== mark) { fs.rmSync(path.join(fsDir, 'System', 'cache'), { recursive: true, force: true }); for (const k of Object.keys(files)) if (k.startsWith('/System/cache/')) delete files[k]; for (const [k, v] of Object.entries(preset)) if (k.startsWith('/System/') || files[k] === undefined) { files[k] = v; applyFile(k, v); } } }
  fs.writeFileSync(markFile, mark);
  // 子系统的运行状态不跨作品重启保留（用快照保存）；清掉上次的实例登记
  for (const k of Object.keys(files)) if (k === '/System/tree.json' || (k.startsWith('/System/kernels/') && !k.endsWith('/'))) { delete files[k]; applyFile(k, null); }
  return files;
}
let win = null;
ipcMain.handle('boot', () => ({ files: loadFiles(), dataDir, args: { w: W, h: H } }));
ipcMain.handle('reset', () => { fs.rmSync(path.join(dataDir, 'preset.version'), { force: true }); return loadFiles(); });
ipcMain.on('files', (_, list) => { for (const [k, v] of list) applyFile(k, v); });
const exportsDir = () => path.join(dataDir, '导出');
ipcMain.handle('export-info', () => exportsDir());
ipcMain.handle('export', (_, { file, data }) => { try { const f = path.resolve(file); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); return { ok: true, path: f }; } catch (e) { return { err: e.message }; } });
ipcMain.handle('import', (_, file) => { try { const f = path.resolve(file); return { ok: true, name: path.basename(f), data: fs.readFileSync(f, 'utf8') }; } catch (e) { return { err: e.message }; } });
ipcMain.handle('pick', async (_, { save, name }) => { const r = save ? await dialog.showSaveDialog(win, { title: '保存到本机', defaultPath: path.join(exportsDir(), name || '') }) : await dialog.showOpenDialog(win, { title: '从本机导入', properties: ['openFile'] }); return r.canceled ? null : save ? r.filePath : r.filePaths[0]; });

app.whenReady().then(() => {
  const web = session.fromPartition('persist:web'); web.setPermissionRequestHandler((_w, p, cb) => cb(['fullscreen', 'clipboard-sanitized-write'].includes(p)));
  web.setUserAgent(web.getUserAgent().replace(/\s(Electron|nested-os|Nested OS|NestedOS)\/[\S]+/gi, ''));
  win = new BrowserWindow({ width: W || 1480, height: H || 900, useContentSize: true, title: 'Nested OS', backgroundColor: '#12303a', autoHideMenuBar: true, show: false,
    webPreferences: { preload: path.join(HERE, 'preload.cjs'), webviewTag: true, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, nodeIntegrationInWorker: false } });
  win.removeMenu(); if (W && H) win.setContentSize(W, H); win.on('page-title-updated', e => e.preventDefault()); win.webContents.setBackgroundThrottling(false);
  win.once('ready-to-show', () => { if (W && H) win.show(); else { win.show(); } });
  // 外部网页：没有预加载脚本、没有 Node，不能接触系统内部对象；新窗口在浏览器应用内部打开
  win.webContents.on('will-attach-webview', (_e, prefs, params) => { delete prefs.preload; prefs.nodeIntegration = false; prefs.contextIsolation = true; prefs.sandbox = true; prefs.webSecurity = true; prefs.backgroundThrottling = false; params.partition = 'persist:web'; });
  win.webContents.on('did-attach-webview', (_e, wc) => {
    wc.setBackgroundThrottling(false); wc.setWindowOpenHandler(({ url }) => { if (/^https?:|^about:blank/.test(url)) win.webContents.send('new-tab', { from: wc.id, url }); return { action: 'deny' }; });
    wc.on('will-navigate', (e, url) => { if (!/^(https?|about|data|blob):/i.test(url)) e.preventDefault(); }); wc.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && (i.key === 'F12' || (i.control && i.key.toLowerCase() === 'w'))) e.preventDefault(); });
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && ((i.control && ['r', 'w', '-', '=', '0', 'p'].includes(i.key.toLowerCase())) || i.key === 'F5')) win.webContents.send('hotkey', i.key); if (i.type === 'keyDown' && ((i.control && ['r', 'w', '-', '=', '0'].includes(i.key.toLowerCase())) || i.key === 'F5')) e.preventDefault(); });
  if (arg('log') !== null || process.env.NOS_LOG) win.webContents.on('console-message', d => console.log('[页面]', d.message));
  win.webContents.on('render-process-gone', (_e, d) => console.error('渲染进程退出', d.reason));
  win.loadFile(path.join(ROOT, 'src', 'root', 'index.html'));
});
app.on('window-all-closed', () => app.quit());
