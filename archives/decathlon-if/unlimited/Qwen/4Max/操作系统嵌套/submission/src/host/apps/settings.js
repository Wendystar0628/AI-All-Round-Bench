'use strict';
// 根系统设置：系统名称、壁纸、强调色、界面缩放；与快捷设置共用同一份状态。
const { el } = require('../desktop.js');

const WALLPAPERS = [
  { value: 'landscape', label: '山峦晨曦', file: 'assets/wallpaper-landscape.png' },
  { value: 'dusk', label: '紫霞黄昏', file: 'assets/wallpaper-dusk.png' },
  { value: 'aurora', label: '极光夜空', file: 'assets/wallpaper-aurora.png' }
];
const ACCENTS = ['#8b5cf6', '#f5b942', '#5cc8ff', '#7dd88f', '#ff8a94', '#f472b6'];
const SCALES = [1, 1.25, 1.5, 1.75];

class SettingsApp {
  constructor(os) { this.os = os; this.win = null; }
  reset() { if (this.win) { this.os.desktop.removeWin(this.win); this.win = null; } }
  syncQuick() { if (this.win) this.render(); }
  open() {
    if (this.win) { this.os.desktop.focusWin(this.win.id); this.render(); return; }
    const w = this.os.desktop.createWindow({ appId: 'settings', title: '设置', w: 560, h: 520 });
    this.win = w;
    const body = el('div', 'app-body');
    const scroll = el('div', 'settings-body');
    body.appendChild(scroll);
    w.contentEl.appendChild(body);
    w._body = scroll;
    w.onClose = () => { this.win = null; };
    this.render();
  }
  render() {
    if (!this.win) return;
    const s = this.os.settings;
    const body = this.win._body;
    body.innerHTML = '';
    // 系统名称
    const nameRow = el('div', 'settings-row');
    const nl = el('span', 'lbl'); nl.textContent = '系统名称';
    const ni = el('input', 'field'); ni.dataset.testid = 'settings-name'; ni.value = s.systemName;
    ni.style.width = '100%';
    ni.addEventListener('keydown', e => e.stopPropagation());
    ni.addEventListener('change', () => { s.systemName = ni.value || 'Outer'; this.os.persistSettings(); this.os.desktop.tickClock(); });
    nameRow.append(nl, ni);
    body.appendChild(nameRow);
    // 壁纸
    const wpRow = el('div', 'settings-row');
    const wl = el('span', 'lbl'); wl.textContent = '壁纸';
    const wpWrap = el('div', 'swatch-row');
    wpWrap.dataset.testid = 'settings-wallpaper';
    for (const wp of WALLPAPERS) {
      const sw = el('button', 'swatch' + (s.wallpaper === wp.value ? ' active' : ''));
      sw.dataset.testid = 'settings-wallpaper-option';
      sw.dataset.value = wp.value;
      sw.title = wp.label;
      sw.style.backgroundImage = 'url(' + wp.file + ')';
      sw.onclick = () => { s.wallpaper = wp.value; this.os.persistSettings(); this.os.desktop.applySettings(); this.render(); };
      wpWrap.appendChild(sw);
    }
    wpRow.append(wl, wpWrap);
    body.appendChild(wpRow);
    // 强调色
    const acRow = el('div', 'settings-row');
    const al = el('span', 'lbl'); al.textContent = '强调色';
    const acWrap = el('div', 'swatch-row');
    acWrap.dataset.testid = 'settings-accent';
    for (const col of ACCENTS) {
      const dot = el('button', 'accent-dot' + (s.accent === col ? ' active' : ''));
      dot.dataset.testid = 'settings-accent-option';
      dot.dataset.value = col;
      dot.style.background = col;
      dot.onclick = () => { s.accent = col; this.os.persistSettings(); this.os.desktop.applySettings(); this.render(); };
      acWrap.appendChild(dot);
    }
    acRow.append(al, acWrap);
    body.appendChild(acRow);
    // 缩放
    const scRow = el('div', 'settings-row');
    const sl = el('span', 'lbl'); sl.textContent = '界面缩放';
    const scWrap = el('div', 'scale-row');
    scWrap.dataset.testid = 'settings-scale';
    for (const sc of SCALES) {
      const b = el('button', 'btn small' + (s.scale === sc ? ' primary' : ''));
      b.dataset.testid = 'settings-scale-option';
      b.dataset.value = String(sc);
      b.textContent = sc + '×';
      b.onclick = () => { s.scale = sc; this.os.persistSettings(); this.os.desktop.applySettings(); this.render(); };
      scWrap.appendChild(b);
    }
    scRow.append(sl, scWrap);
    body.appendChild(scRow);
    // 说明
    const note = el('div', 'lbl');
    note.style.cssText = 'margin-top:12px;line-height:1.7;';
    note.textContent = '设置即时生效并保存到当前数据目录。缩放后窗口拖动与输入命中仍按缩放比例对应。';
    body.appendChild(note);
  }
}

module.exports = { SettingsApp, WALLPAPERS, ACCENTS, SCALES };
