import { h, clear, icon, esc, APP_META } from './ui.js';
import { ACCENTS, WALLPAPERS } from './theme.js';

export class SettingsApp {
  constructor(os, win, wv, container) {
    this.os = os; this.win = win; this.wv = wv; this.system = os.systems.get(win.systemId);
    this.el = h('div', { class: 'settings-app' });
    container.appendChild(this.el);
    this._build();
    this.syncFromOS();
  }
  _build() {
    this.el.innerHTML = '';
    const head = h('div', { class: 'settings-head' });
    head.innerHTML = `<div class="settings-head-ico">${icon('settings')}</div><div><div class="eyebrow">ROOT SYSTEM · 个性化</div><h2>设置</h2><p>这里的修改会立即作用于根系统桌面与全部根系统应用，并随数据目录保留。</p></div>`;
    const body = h('div', { class: 'settings-body' });
    // System name
    const nameCard = h('section', { class: 'settings-card' });
    nameCard.innerHTML = `<div class="card-title">${icon('monitor')}<div><b>系统名称</b><small>显示在开始菜单、窗口与系统树中</small></div></div>`;
    const nameRow = h('div', { class: 'settings-name-row' });
    this.nameInput = h('input', { class: 'text-input', type: 'text', testid: 'settings-name', attrs: { 'aria-label': '系统名称', maxlength: 40 } });
    this.nameInput.addEventListener('change', () => { this.os.updateSettings({ systemName: this.nameInput.value.trim() || 'NEST 根系统' }); this.os.notify(this.os.root, { title: '系统名称已更新', body: this.os.settings.systemName, type: 'success', silent: true }); });
    this.nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.nameInput.blur(); });
    const nameApply = h('button', { class: 'ui-btn', type: 'button', text: '应用', attrs: { 'aria-label': '应用系统名称' } });
    nameApply.addEventListener('click', () => { this.os.updateSettings({ systemName: this.nameInput.value.trim() || 'NEST 根系统' }); this.syncFromOS(); });
    nameRow.append(this.nameInput, nameApply);
    nameCard.appendChild(nameRow);
    body.appendChild(nameCard);
    // Wallpaper
    const wpCard = h('section', { class: 'settings-card' });
    wpCard.innerHTML = `<div class="card-title">${icon('scene')}<div><b>桌面壁纸</b><small>四张随项目交付的原创矢量风景</small></div></div>`;
    this.wpGroup = h('div', { class: 'wallpaper-options', testid: 'settings-wallpaper', attrs: { role: 'radiogroup', 'aria-label': '壁纸' } });
    for (const wp of WALLPAPERS) {
      const b = h('button', {
        class: 'wallpaper-option', type: 'button', dataset: { value: wp.id, wallpaper: wp.id }, attrs: { role: 'radio', 'aria-label': '壁纸：' + wp.name, 'aria-checked': 'false' },
      });
      b.innerHTML = `<span class="wp-thumb" style="background-image:url('/assets/wallpapers/${wp.id}')"><span class="wp-check">${icon('check')}</span></span>
        <span class="wp-meta"><b>${esc(wp.name)}</b><small>${esc(wp.tone)}</small></span>`;
      b.addEventListener('click', () => {
        this.os.updateSettings({ wallpaper: wp.id });
        this.os.notify(this.os.root, { title: '壁纸已更换', body: wp.name, type: 'success', silent: true });
      });
      this.wpGroup.appendChild(b);
    }
    wpCard.appendChild(this.wpGroup);
    body.appendChild(wpCard);
    // Accent
    const accCard = h('section', { class: 'settings-card' });
    accCard.innerHTML = `<div class="card-title">${icon('sun')}<div><b>强调色</b><small>影响按钮、焦点描边、进度与任务栏高亮</small></div></div>`;
    this.accentGroup = h('div', { class: 'accent-options', testid: 'settings-accent', attrs: { role: 'radiogroup', 'aria-label': '强调色' } });
    for (const [id, acc] of Object.entries(ACCENTS)) {
      const b = h('button', {
        class: 'accent-option', type: 'button', dataset: { value: id, accent: id }, attrs: { role: 'radio', 'aria-label': '强调色：' + acc.name, 'aria-checked': 'false' },
      });
      b.innerHTML = `<span class="accent-swatch" style="background:linear-gradient(135deg, ${acc.color}, ${acc.second})"><span class="wp-check">${icon('check')}</span></span><span>${esc(acc.name)}</span>`;
      b.addEventListener('click', () => {
        this.os.updateSettings({ accent: id });
        this.os.notify(this.os.root, { title: '强调色已切换', body: acc.name, type: 'success', silent: true });
      });
      this.accentGroup.appendChild(b);
    }
    accCard.appendChild(this.accentGroup);
    body.appendChild(accCard);
    // Scale
    const scaleCard = h('section', { class: 'settings-card' });
    scaleCard.innerHTML = `<div class="card-title">${icon('fullscreen')}<div><b>界面缩放</b><small>调整根系统的逻辑像素密度；输入、窗口拖动与网络视图仍按同一比例对应</small></div></div>`;
    this.scaleGroup = h('div', { class: 'scale-options', testid: 'settings-scale', attrs: { role: 'radiogroup', 'aria-label': '界面缩放' } });
    for (const val of ['0.85', '1', '1.15', '1.25']) {
      const b = h('button', {
        class: 'scale-option', type: 'button', dataset: { value: val, scale: val }, attrs: { role: 'radio', 'aria-label': `界面缩放 ${Math.round(Number(val) * 100)}%`, 'aria-checked': 'false' },
      });
      b.innerHTML = `<span class="scale-preview"><span style="font-size:${Math.round(15 * Number(val))}px">Aa</span></span><b>${Math.round(Number(val) * 100)}%</b>`;
      b.addEventListener('click', () => { this.os.updateSettings({ scale: Number(val) }); });
      this.scaleGroup.appendChild(b);
    }
    scaleCard.appendChild(this.scaleGroup);
    body.appendChild(scaleCard);
    // Quick settings shared state
    const quickCard = h('section', { class: 'settings-card' });
    quickCard.innerHTML = `<div class="card-title">${icon('widgets')}<div><b>快捷设置（与托盘面板共用一份状态）</b><small>免打扰、无线网络、音量与护眼模式</small></div></div>`;
    const quickGrid = h('div', { class: 'settings-quick-grid' });
    const mkToggle = (label, iconName, getter, setter) => {
      const b = h('button', { class: 'settings-toggle', type: 'button', attrs: { 'aria-label': label } });
      b.innerHTML = `${icon(iconName)}<span>${label}</span><span class="switch"><i></i></span>`;
      b.addEventListener('click', () => { setter(!getter()); this.syncFromOS(); });
      return b;
    };
    this.dndToggle = mkToggle('免打扰', 'dnd', () => !!this.os.settings.dnd, (v) => this.os.updateSettings({ dnd: v }));
    this.wifiToggle = mkToggle('无线网络', 'wifi', () => !!this.os.settings.quick.wifi, (v) => this.os.updateSettings({ quick: { wifi: v } }));
    this.nightToggle = mkToggle('夜间护眼', 'sun', () => !!this.os.settings.quick.nightLight, (v) => this.os.updateSettings({ quick: { nightLight: v } }));
    quickGrid.append(this.dndToggle, this.wifiToggle, this.nightToggle);
    const volRow = h('div', { class: 'settings-volume-row' });
    volRow.innerHTML = `<span>${icon('volume')} 音量</span>`;
    this.volInput = h('input', { type: 'range', min: 0, max: 100, attrs: { 'aria-label': '音量' } });
    this.volInput.addEventListener('input', () => { this.os.updateSettings({ quick: { volume: Number(this.volInput.value) } }); this.volLabel.textContent = this.volInput.value + '%'; });
    this.volLabel = h('b', { text: '68%' });
    volRow.append(this.volInput, this.volLabel);
    quickCard.append(quickGrid, volRow);
    body.appendChild(quickCard);
    // Info card
    const info = h('section', { class: 'settings-card info-card' });
    info.innerHTML = `<div class="card-title">${icon('shield')}<div><b>运行边界</b><small>NestedOS 1.0 · Electron ${esc(this.os.hostInfo?.electron || '')} · Chromium ${esc(this.os.hostInfo?.chrome || '')}</small></div></div>
      <ul class="settings-info-list">
        <li><b>根系统</b> 由宿主直接实现，负责日常桌面、电子表格、小组件与真实 Chromium 网页。</li>
        <li><b>子系统</b> 的桌面、窗口、应用与调度来自父系统文件系统中的内核程序；改写并重启即改变行为。</li>
        <li><b>浏览器</b> 使用真实 Chromium 内核，外部页面的执行与网络不计入自定义逻辑预算，网页视图不接触宿主对象。</li>
        <li><b>数据目录</b> <code>${esc(this.os.hostInfo?.dataDir || '—')}</code></li>
      </ul>`;
    body.appendChild(info);
    this.el.append(head, body);
  }
  syncFromOS() {
    if (!this.el) return;
    const st = this.os.settings;
    if (this.nameInput && document.activeElement !== this.nameInput) this.nameInput.value = st.systemName || 'NEST 根系统';
    for (const b of this.el.querySelectorAll('.wallpaper-option')) {
      const on = b.dataset.value === st.wallpaper;
      b.classList.toggle('selected', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
    }
    for (const b of this.el.querySelectorAll('.accent-option')) {
      const on = b.dataset.value === st.accent;
      b.classList.toggle('selected', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
    }
    for (const b of this.el.querySelectorAll('.scale-option')) {
      const on = Math.abs(Number(b.dataset.value) - Number(st.scale || 1)) < 0.001;
      b.classList.toggle('selected', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
    }
    const setTog = (el, on) => { if (el) el.classList.toggle('on', !!on); };
    setTog(this.dndToggle, st.dnd); setTog(this.wifiToggle, st.quick.wifi); setTog(this.nightToggle, st.quick.nightLight);
    if (this.volInput) { this.volInput.value = st.quick.volume; this.volLabel.textContent = st.quick.volume + '%'; }
  }
  tickUi() {}
  destroy() {}
}
