import { NestedOS } from './ui.js';
import { SheetModel } from './sheet.js';

window.__sheetModule = { SheetModel };
const stage = document.getElementById('app-stage');
try {
  window.os = new NestedOS(stage);
} catch (error) {
  console.error(error);
  const boot = document.getElementById('boot-screen');
  boot.innerHTML = '';
  const title = document.createElement('div');
  title.className = 'boot-title';
  title.textContent = '启动失败';
  const message = document.createElement('pre');
  message.style.cssText = 'color:#ff9ca7;max-width:80%;white-space:pre-wrap;font-size:12px';
  message.textContent = error.stack || error.message;
  boot.append(title, message);
}
