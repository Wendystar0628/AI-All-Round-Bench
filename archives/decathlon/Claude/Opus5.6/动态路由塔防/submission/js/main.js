import { App } from './app.js';
import { UI } from './menus.js';
import { Input } from './input.js';
import { installExport } from './demo.js';

const bar = document.querySelector('.boot-bar i'), msg = document.querySelector('#boot-msg'); const step = (k, t) => { bar.style.transform = `scaleX(${k})`; if (t) msg.textContent = t; };
const next = () => new Promise(r => { const t = setTimeout(r, 60); requestAnimationFrame(() => { clearTimeout(t); setTimeout(r, 0); }); });
async function boot() {
  await next(); const app = window.app = new App(document.getElementById('view')); step(0.15, '正在编译设备模型'); await next(); app.init(step); await next();
  installExport(app); app.ui = new UI(app); app.input = new Input(app); app.backdrop('intranet'); app.ui.show('title'); step(1, '守护进程已上线'); app.frame(0.016); await next(); document.getElementById('boot').classList.add('done'); setTimeout(() => document.getElementById('boot').remove(), 800); app.start(); app.ready = true;
}
boot().catch(e => { console.error(e); msg.textContent = `启动失败：${e.message}`; });
