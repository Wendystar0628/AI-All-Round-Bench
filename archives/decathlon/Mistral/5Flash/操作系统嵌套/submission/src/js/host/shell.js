/* Nested OS — 根系统桌面外壳：桌面图标 / 任务栏 / 开始菜单 / 托盘 / 设置 */
(function () {
'use strict';
const Host = window.Host;
const { Icons, FS, WM, Notifications, UI, Clipboard } = Host;

const Settings = Host.Settings = {
  data: {
    systemName: 'Aurora OS',
    wallpaper: 'assets/wallpapers/dusk-lake.png',
    accent: '#4fc3f7',
    scale: 1,
    dnd: false,
    rootBudget: 260000,
    memQuota: 8000000,
    storageQuota: 20000000
  },
  async load() {
    try {
      const text = await window.hostAPI.dataRead('settings.json');
      if (text && !text.__error) Object.assign(this.data, JSON.parse(text));
    } catch (e) {}
    this.apply();
  },
  async save() {
    try { await window.hostAPI.dataWrite('settings.json', JSON.stringify(this.data)); } catch (e) {}
  },
  apply() {
    document.documentElement.style.setProperty('--accent', this.data.accent);
    document.body.style.zoom = String(this.data.scale || 1);
    const desk = document.getElementById('desktop');
    if (desk) desk.style.backgroundImage = `url("${this.data.wallpaper}")`;
    Notifications.dnd = !!this.data.dnd;
    const nameEl = document.getElementById('start-sysname');
    if (nameEl) nameEl.textContent = this.data.systemName;
  },
  set(key, value) {
    this.data[key] = value;
    this.apply();
    this.save();
    if (Host.onSettingsChange) Host.onSettingsChange(key, value);
  }
};

const Shell = Host.Shell = {
  desktopIconsEl: null,
  selectedIcon: null,
  startOpen: false,

  init() {
    this.desktopIconsEl = document.getElementById('desktop-icons');
    this._buildTaskbar();
    this._buildStartMenu();
    this._buildNotifyPanel();
    this.refreshDesktopIcons();
    FS.onChange(() => this.refreshDesktopIcons());
    this._startClock();
    // 桌面右键
    document.getElementById('desktop').addEventListener('contextmenu', (e) => {
      if (e.target.closest('.window') || e.target.closest('.desktop-icon') || e.target.closest('#taskbar')) return;
      e.preventDefault();
      this._desktopCtxMenu(e.clientX, e.clientY);
    });
    // 桌面空白单击取消选中
    document.getElementById('desktop').addEventListener('mousedown', (e) => {
      if (e.target.id === 'desktop' || e.target.id === 'desktop-icons') {
        this.selectIcon(null);
        if (this.startOpen) this.toggleStart(false);
        UI.closeCtx();
      }
    });
    // 全局键盘
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { this.toggleStart(false); UI.closeCtx(); Notifications.panelEl.classList.remove('open'); }
    });
    document.addEventListener('mousedown', (e) => {
      if (this.startOpen && !e.target.closest('#start-menu') && !e.target.closest('#start-button')) this.toggleStart(false);
      const np = document.getElementById('notify-panel');
      if (np.classList.contains('open') && !e.target.closest('#notify-panel') && !e.target.closest('#notifications-toggle')) np.classList.remove('open');
    });
  },

  // ---------- 桌面图标 ----------
  defaultIcons() {
    return [
      { kind: 'app', appId: 'files', label: '文件管理器', icon: Icons.get('files') },
      { kind: 'app', appId: 'spreadsheet', label: '电子表格', icon: Icons.get('spreadsheet') },
      { kind: 'app', appId: 'browser', label: '浏览器', icon: Icons.get('browser') },
      { kind: 'app', appId: 'editor', label: '文本编辑器', icon: Icons.get('editor') },
      { kind: 'file', path: '/Recycle', label: '回收站', icon: Icons.get('recycle') }
    ];
  },

  refreshDesktopIcons() {
    if (!this.desktopIconsEl) return;
    this.desktopIconsEl.innerHTML = '';
    const items = this.defaultIcons();
    // /Desktop 目录中的文件
    const deskFiles = FS.list('/Desktop') || [];
    for (const f of deskFiles) {
      items.push({ kind: 'file', path: f.path, label: f.name, icon: Icons.fileIcon(f.path, f.type === 'dir') });
    }
    for (const it of items) {
      const el = document.createElement('div');
      el.className = 'desktop-icon';
      el.dataset.testid = 'desktop-icon';
      if (it.kind === 'app') el.dataset.appId = it.appId;
      else el.dataset.filePath = it.path;
      const img = document.createElement('img');
      img.className = 'icon-img'; img.src = it.icon; img.draggable = false;
      const label = document.createElement('div');
      label.className = 'icon-label'; label.textContent = it.label;
      el.appendChild(img); el.appendChild(label);
      el.addEventListener('click', (e) => { e.stopPropagation(); this.selectIcon(el, it); });
      el.addEventListener('dblclick', (e) => { e.stopPropagation(); this.openIconItem(it); });
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault(); e.stopPropagation();
        this.selectIcon(el, it);
        this._iconCtxMenu(e.clientX, e.clientY, it);
      });
      // 拖动桌面文件图标到子系统窗口
      if (it.kind === 'file' && it.path !== '/Recycle') {
        el.addEventListener('mousedown', (e) => {
          if (e.button !== 0) return;
          const startX = e.clientX, startY = e.clientY;
          const onMove = (ev) => {
            if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) > 6) {
              window.removeEventListener('mousemove', onMove);
              window.removeEventListener('mouseup', onUp);
              Host.Drag.start({
                paths: [{ path: it.path, name: it.label, type: FS.isDir(it.path) ? 'dir' : 'file' }],
                sourceSystem: 'outer', sourceLabel: it.label
              });
            }
          };
          const onUp = () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        });
      }
      this.desktopIconsEl.appendChild(el);
    }
  },

  selectIcon(el, item) {
    if (this.selectedIcon) this.selectedIcon.classList.remove('selected');
    this.selectedIcon = el;
    this._selectedItem = item || null;
    if (el) el.classList.add('selected');
  },

  openIconItem(it) {
    if (it.kind === 'app') Host.Apps.launch(it.appId);
    else Host.openPath(it.path);
  },

  _iconCtxMenu(x, y, it) {
    if (it.kind === 'app') {
      UI.ctxMenu(x, y, [
        { label: '打开', action: () => Host.Apps.launch(it.appId) }
      ]);
      return;
    }
    const items = [
      { label: '打开', action: () => Host.openPath(it.path) },
      { label: '重命名', action: async () => {
        const name = await UI.prompt('重命名', '新名称', it.label);
        if (name) {
          const r = FS.rename(it.path, name);
          if (!r.ok) UI.toast('重命名失败', r.error);
        }
      } },
      { label: '复制', action: () => { Host.Clipboard.set('', { files: [it.path], op: 'copy' }); UI.toast('已复制', it.label); } },
      { sep: true },
      { label: '删除（移入回收站）', action: async () => {
        const r = FS.del(it.path);
        if (r.ok) Notifications.notify({ title: '文件已删除', body: it.label + ' 已移入回收站', source: 'outer' });
        else UI.toast('删除失败', r.error);
      } }
    ];
    if (it.path === '/Recycle') {
      items.length = 0;
      items.push({ label: '打开回收站', action: () => Host.Apps.launch('files', { path: '/Recycle' }) });
      items.push({ label: '清空回收站', action: () => { FS.recycleEmpty(); UI.toast('回收站', '已清空'); } });
    }
    UI.ctxMenu(x, y, items);
  },

  _desktopCtxMenu(x, y) {
    UI.ctxMenu(x, y, [
      { label: '新建子系统…', testid: 'system-new', action: () => Host.Carriers && Host.Carriers.createDialog() },
      { label: '新建文本文件', action: async () => {
        const name = await UI.prompt('新建文件', '文件名', '新建文本文件.txt');
        if (name) {
          const r = FS.write(FS.join('/Desktop', name), '');
          if (!r.ok) UI.toast('新建失败', r.error);
        }
      } },
      { label: '新建文件夹', action: async () => {
        const name = await UI.prompt('新建文件夹', '文件夹名', '新建文件夹');
        if (name) {
          const r = FS.mkdir(FS.join('/Desktop', name));
          if (!r.ok) UI.toast('新建失败', r.error);
        }
      } },
      { sep: true },
      { label: '粘贴', disabled: !(Clipboard.get() && Clipboard.get().extra && Clipboard.get().extra.files), action: () => Host.pasteFilesTo('/Desktop') },
      { sep: true },
      { label: '小组件面板', action: () => Host.Apps.launch('widgets') },
      { label: '显示设置', action: () => Host.Apps.launch('settings') },
      { sep: true },
      { label: '操作说明', action: () => Host.Apps.launch('help') },
      { label: '关于 ' + Settings.data.systemName, action: () => Host.Apps.launch('help', { page: 'about' }) }
    ]);
  },

  // ---------- 任务栏 ----------
  _buildTaskbar() {
    const bar = document.getElementById('taskbar');
    bar.innerHTML = '';
    // 开始按钮
    const start = document.createElement('button');
    start.id = 'start-button';
    start.dataset.testid = 'start-toggle';
    const logo = document.createElement('img');
    logo.className = 'logo'; logo.src = Icons.get('system', Settings.data.accent);
    const label = document.createElement('span'); label.textContent = '开始';
    start.appendChild(logo); start.appendChild(label);
    start.addEventListener('click', (e) => { e.stopPropagation(); this.toggleStart(); });
    bar.appendChild(start);
    // 固定应用
    const pinned = document.createElement('div');
    pinned.id = 'pinned-apps';
    const pinnedApps = [
      { appId: 'files', icon: 'files', label: '文件管理器' },
      { appId: 'spreadsheet', icon: 'spreadsheet', label: '电子表格' },
      { appId: 'browser', icon: 'browser', label: '浏览器' },
      { appId: 'editor', icon: 'editor', label: '编辑器' },
      { appId: 'tasks', icon: 'tasks', label: '任务管理器' },
      { appId: 'settings', icon: 'settings', label: '设置' }
    ];
    for (const p of pinnedApps) {
      const el = document.createElement('div');
      el.className = 'pinned-app';
      el.title = p.label;
      el.dataset.testid = 'launch-' + p.appId;
      const img = document.createElement('img'); img.src = Icons.get(p.icon); img.draggable = false;
      el.appendChild(img);
      el.addEventListener('click', () => Host.Apps.launch(p.appId));
      pinned.appendChild(el);
    }
    bar.appendChild(pinned);
    // 窗口列表
    const wins = document.createElement('div');
    wins.id = 'taskbar-windows';
    bar.appendChild(wins);
    // 托盘
    const tray = document.createElement('div');
    tray.id = 'tray';
    const widgetsBtn = document.createElement('div');
    widgetsBtn.className = 'tray-btn';
    widgetsBtn.dataset.testid = 'widgets-toggle';
    widgetsBtn.title = '小组件面板';
    const wImg = document.createElement('img'); wImg.src = Icons.get('widgets'); wImg.style.width = '16px'; wImg.style.height = '16px';
    widgetsBtn.appendChild(wImg);
    widgetsBtn.addEventListener('click', () => Host.Apps.launch('widgets'));
    tray.appendChild(widgetsBtn);

    const sysBtn = document.createElement('div');
    sysBtn.className = 'tray-btn';
    sysBtn.id = 'tray-systems';
    sysBtn.title = '子系统';
    const sImg = document.createElement('img'); sImg.src = Icons.get('system'); sImg.style.width = '16px'; sImg.style.height = '16px';
    sysBtn.appendChild(sImg);
    this._sysDot = document.createElement('span'); this._sysDot.className = 'dot'; this._sysDot.style.display = 'none';
    sysBtn.appendChild(this._sysDot);
    sysBtn.addEventListener('click', (e) => { e.stopPropagation(); this._systemsMenu(e.clientX, e.clientY); });
    tray.appendChild(sysBtn);

    const notifBtn = document.createElement('div');
    notifBtn.className = 'tray-btn';
    notifBtn.id = 'notifications-toggle';
    notifBtn.dataset.testid = 'notifications-toggle';
    notifBtn.title = '通知中心';
    const nImg = document.createElement('img'); nImg.src = Icons.get('note'); nImg.style.width = '16px'; nImg.style.height = '16px';
    notifBtn.appendChild(nImg);
    const dot = document.createElement('span'); dot.className = 'dot'; dot.style.display = 'none';
    notifBtn.appendChild(dot);
    notifBtn.addEventListener('click', (e) => { e.stopPropagation(); Notifications.togglePanel(); });
    tray.appendChild(notifBtn);

    const clock = document.createElement('div');
    clock.id = 'tray-clock';
    tray.appendChild(clock);
    this._clockEl = clock;
    bar.appendChild(tray);
  },

  _startClock() {
    const tick = () => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');
      this._clockEl.innerHTML = `${hh}:${mm}<br><span style="font-size:10px">${now.getMonth() + 1}月${now.getDate()}日</span>`;
    };
    tick();
    setInterval(tick, 1000);
  },

  setSystemIndicator(count) {
    if (this._sysDot) this._sysDot.style.display = count > 0 ? 'block' : 'none';
  },

  _systemsMenu(x, y) {
    const items = [];
    const subs = Host.Carriers ? Host.Carriers.listDeep() : [];
    items.push({ label: '新建子系统…', testid: 'system-new', action: () => Host.Carriers.createDialog() });
    if (subs.length) items.push({ sep: true });
    for (const s of subs) {
      items.push({
        label: `${s.name}（${s.state}）`,
        hint: '深度 ' + s.depth,
        action: () => Host.Carriers.focusSystem(s.id)
      });
    }
    UI.ctxMenu(x, y - 200, items);
  },

  // ---------- 开始菜单 ----------
  _buildStartMenu() {
    const menu = document.getElementById('start-menu');
    menu.innerHTML = '';
    const search = document.createElement('div');
    search.id = 'start-search';
    const input = document.createElement('input');
    input.placeholder = '搜索应用与文件…';
    input.dataset.testid = 'start-search';
    search.appendChild(input);
    menu.appendChild(search);
    const apps = document.createElement('div');
    apps.id = 'start-apps';
    menu.appendChild(apps);
    const footer = document.createElement('div');
    footer.id = 'start-footer';
    const name = document.createElement('span');
    name.id = 'start-sysname';
    name.textContent = Settings.data.systemName;
    name.style.fontWeight = 'bold';
    footer.appendChild(name);
    const spacer = document.createElement('span'); spacer.className = 'flex1'; footer.appendChild(spacer);
    const helpBtn = document.createElement('button'); helpBtn.textContent = '操作说明';
    helpBtn.addEventListener('click', () => { this.toggleStart(false); Host.Apps.launch('help'); });
    footer.appendChild(helpBtn);
    menu.appendChild(footer);
    this._startAppsEl = apps;
    this._startSearchInput = input;
    input.addEventListener('input', () => this._renderStartApps(input.value));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = apps.querySelector('.start-app');
        if (first) first.click();
      }
    });
    this._renderStartApps('');
  },

  _renderStartApps(filter) {
    const apps = this._startAppsEl;
    if (!apps) return;
    apps.innerHTML = '';
    const list = Host.Apps.list();
    const f = (filter || '').trim().toLowerCase();
    for (const a of list) {
      if (f && !(a.name.toLowerCase().includes(f) || (a.keywords || '').toLowerCase().includes(f))) continue;
      const el = document.createElement('div');
      el.className = 'start-app';
      el.dataset.testid = 'launch-' + a.appId;
      const img = document.createElement('img'); img.src = a.icon; img.draggable = false;
      const span = document.createElement('span'); span.textContent = a.name;
      el.appendChild(img); el.appendChild(span);
      el.addEventListener('click', () => { this.toggleStart(false); Host.Apps.launch(a.appId); });
      apps.appendChild(el);
    }
    // 匹配的文件
    if (f) {
      const matches = this._searchFiles(f);
      for (const m of matches.slice(0, 8)) {
        const el = document.createElement('div');
        el.className = 'start-app';
        const img = document.createElement('img'); img.src = Icons.fileIcon(m.path, m.type === 'dir');
        const span = document.createElement('span'); span.textContent = m.path;
        el.appendChild(img); el.appendChild(span);
        el.addEventListener('click', () => { this.toggleStart(false); Host.openPath(m.path); });
        apps.appendChild(el);
      }
    }
    if (!apps.children.length) {
      apps.innerHTML = '<div class="dim" style="padding:20px;grid-column:1/3;text-align:center">无匹配结果</div>';
    }
  },

  _searchFiles(f) {
    const out = [];
    const walk = (dir, depth) => {
      if (depth > 3) return;
      const items = FS.list(dir) || [];
      for (const it of items) {
        if (it.name.toLowerCase().includes(f)) out.push(it);
        if (it.type === 'dir' && it.path !== '/Recycle') walk(it.path, depth + 1);
      }
    };
    walk('/', 0);
    return out;
  },

  toggleStart(force) {
    const menu = document.getElementById('start-menu');
    const btn = document.getElementById('start-button');
    this.startOpen = force !== undefined ? force : !this.startOpen;
    menu.classList.toggle('open', this.startOpen);
    btn.classList.toggle('active', this.startOpen);
    if (this.startOpen) {
      this._startSearchInput.value = '';
      this._renderStartApps('');
      setTimeout(() => this._startSearchInput.focus(), 30);
    }
  },

  // ---------- 通知面板 ----------
  _buildNotifyPanel() {
    const panel = document.getElementById('notify-panel');
    panel.innerHTML = '';
    const header = document.createElement('div');
    header.style.cssText = 'display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--border);';
    const title = document.createElement('span'); title.textContent = '通知中心'; title.style.fontWeight = 'bold'; title.style.fontSize = '13px';
    header.appendChild(title);
    const spacer = document.createElement('span'); spacer.className = 'flex1'; header.appendChild(spacer);
    const dndBtn = document.createElement('button');
    dndBtn.textContent = Settings.data.dnd ? '免打扰：开' : '免打扰：关';
    dndBtn.dataset.testid = 'widget-dnd';
    dndBtn.addEventListener('click', () => {
      Settings.set('dnd', !Settings.data.dnd);
      dndBtn.textContent = Settings.data.dnd ? '免打扰：开' : '免打扰：关';
    });
    header.appendChild(dndBtn);
    const clearBtn = document.createElement('button'); clearBtn.textContent = '清空';
    clearBtn.addEventListener('click', () => Notifications.clear());
    header.appendChild(clearBtn);
    panel.appendChild(header);
    const list = document.createElement('div');
    list.id = 'notify-list';
    panel.appendChild(list);
    Notifications.listEl = list;
    Notifications.panelEl = panel;
    Notifications._renderList();
  }
};

})();
