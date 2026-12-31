// 给 3D 舞台导出垫底的静态图：桌面和手机两张透明底 webp，连同它们在画幅里的位置和各个锚点。
//   node scripts/still.mjs mechanical nphard          开发服务器要开着
//   写到 src/pages/task/scenes/<题>/still.webp、still-phone.webp、still.json
// 用本机的 Chrome（无头）。CHROME 可以指到别处，BASE 可以换开发服务器的地址。
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const base = process.env.BASE ?? 'http://localhost:5198';
const chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9680 + Math.floor(Math.random() * 90);
const dir = mkdtempSync(join(tmpdir(), 'still-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const proc = spawn(chrome, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });

let page;
for (let i = 0; i < 80 && !page; i++) {
  await wait(150);
  page = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json()).catch(() => null);
}
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok) => (ws.onopen = ok));
let n = 0;
const waiting = new Map();
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  waiting.get(d.id)?.(d);
};
const send = (method, params = {}) => new Promise((ok) => (waiting.set(++n, (d) => ok(d.result ?? d)), ws.send(JSON.stringify({ id: n, method, params }))));
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};

try {
  for (const slug of process.argv.slice(2)) {
    const out = {};
    for (const [name, w, h, file, scale] of [['wide', 1440, 1000, 'still', 1.5], ['phone', 390, 844, 'still-phone', 2.4]]) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
      await send('Page.navigate', { url: `${base}/tasks/${slug}/?stay&still` });
      let shot;
      for (let i = 0; i < 80 && !shot; i++) {
        await wait(250);
        shot = await ev(`(async () => { const el = document.querySelector('.stage'); if (!el?.stage) return null; el.scrollIntoView(); if (!el.classList.contains('is-live')) return null; await document.fonts.ready; return el.stage.s.still(${scale}); })()`).catch(() => null);
      }
      if (!shot) throw new Error(`${slug} 没有画出来`);
      const at = `src/pages/task/scenes/${slug}/${file}.webp`, bytes = Buffer.from(shot.image.split(',')[1], 'base64');
      writeFileSync(join(root, at), bytes);
      out[name] = { src: `/${at}`, box: shot.box, points: shot.points };
      console.log(at, `${(bytes.length / 1024).toFixed(0)} KB`, shot.box.join(' '));
    }
    writeFileSync(join(root, `src/pages/task/scenes/${slug}/still.json`), `${JSON.stringify(out)}\n`);
  }
} finally {
  await send('Browser.close').catch(() => {});
  proc.kill();
  await wait(500);
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {}
}
