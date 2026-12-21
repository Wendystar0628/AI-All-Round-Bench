import { h, clear, icon, esc, clamp } from './ui.js';

function normalizeUrlInput(input) {
  let s = String(input ?? '').trim();
  if (!s) return null;
  if (s === 'about:blank') return s;
  if (/^(javascript|file|data|vbscript):/i.test(s)) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^\/\//.test(s)) return 'https:' + s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[\w.-]+:\d+/.test(s)) return s;
  if (!/\s/.test(s) && /^[\w.-]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(s)) return 'https://' + s;
  if (/^localhost(:\d+)?(\/.*)?$/i.test(s)) return 'http://' + s;
  return 'https://www.bing.com/search?q=' + encodeURIComponent(s);
}

export class BrowserApp {
  constructor(os, win, wv, container) {
    this.os = os; this.win = win; this.wv = wv; this.system = os.systems.get(win.systemId);
    this.systemView = os.views.get(win.systemId);
    this.tabs = [];
    this.tabSeq = 0;
    this.activeId = null;
    this.el = h('div', { class: 'browser-app' });
    container.appendChild(this.el);
    this._keyHandler = (e) => {
      if (!this.os.isWindowFocused?.(this.win)) return;
      if (this.system.effectiveState() !== 'running') return;
      const active = document.activeElement;
      if (active && active !== document.body && !this.el.contains(active)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (!ctrl) return;
      const k = e.key.toLowerCase();
      if (k === 'l') { e.preventDefault(); this.addressInput.focus(); this.addressInput.select(); }
      else if (k === 't') { e.preventDefault(); this.newTab(null, { activate: true, focusAddress: true }); }
      else if (k === 'w') { e.preventDefault(); const t = this.currentTab(); if (t) this.closeTab(t.tabId); }
    };
    document.addEventListener('keydown', this._keyHandler);
    this._buildChrome();
    this.os.activeBrowserWindowId = win.id;
    this.newTab(this.win.appState.tabSeedUrl || null, { activate: true, silent: true, noFocus: true });
  }
  _buildChrome() {
    this.el.innerHTML = '';
    const chrome = h('div', { class: 'browser-chrome' });
    const tabRow = h('div', { class: 'browser-tabrow' });
    this.tabsEl = h('div', { class: 'browser-tabs', attrs: { role: 'tablist', 'aria-label': '浏览器标签' } });
    this.newTabBtn = h('button', { class: 'browser-newtab', testid: 'browser-new-tab', type: 'button', attrs: { 'aria-label': '新建标签页', title: '新建标签页' }, html: icon('plus') });
    this.newTabBtn.addEventListener('click', (e) => { e.stopPropagation(); this.newTab(null, { activate: true, focusAddress: true }); });
    tabRow.append(this.tabsEl, this.newTabBtn);
    const nav = h('div', { class: 'browser-nav' });
    this.backBtn = h('button', { class: 'browser-nav-btn', testid: 'browser-back', type: 'button', attrs: { 'aria-label': '后退', title: '后退' }, html: icon('chevron-left') });
    this.forwardBtn = h('button', { class: 'browser-nav-btn', testid: 'browser-forward', type: 'button', attrs: { 'aria-label': '前进', title: '前进' }, html: icon('chevron-right') });
    this.reloadBtn = h('button', { class: 'browser-nav-btn reload-btn', testid: 'browser-reload', type: 'button', attrs: { 'aria-label': '重新加载', title: '重新加载' }, html: icon('refresh') });
    this.backBtn.addEventListener('click', () => this.goBack());
    this.forwardBtn.addEventListener('click', () => this.goForward());
    this.reloadBtn.addEventListener('click', () => this.reloadOrStop());
    const addressWrap = h('div', { class: 'browser-address-wrap' });
    const lock = h('span', { class: 'browser-address-lock', html: icon('lock') });
    this.addressInput = h('input', {
      class: 'browser-address', testid: 'browser-address', type: 'text', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off',
      placeholder: '输入网址或搜索关键词，例如 bilibili.com', attrs: { 'aria-label': '网址或搜索' },
    });
    this.addressInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        const url = normalizeUrlInput(this.addressInput.value);
        if (!url) { this.addressInput.value = this.currentTab()?.url || ''; this.systemView?.toast('请输入有效的 http/https 地址或搜索词', 'warning'); return; }
        this.navigate(url);
        this.addressInput.blur();
      } else if (e.key === 'Escape') {
        this.addressInput.value = this.currentTab()?.url === 'about:blank' ? '' : (this.currentTab()?.url || '');
        this.addressInput.blur();
      }
    });
    this.addressInput.addEventListener('focus', () => this.addressInput.select());
    addressWrap.append(lock, this.addressInput);
    this.goBtn = h('button', { class: 'browser-go-btn', testid: 'browser-go', type: 'button', attrs: { 'aria-label': '前往', title: '前往' }, html: `${icon('chevron-right')}<span>前往</span>` });
    this.goBtn.addEventListener('click', () => {
      const url = normalizeUrlInput(this.addressInput.value);
      if (!url) { this.systemView?.toast('请输入有效的网址或搜索词', 'warning'); return; }
      this.navigate(url);
    });
    this.loadChip = h('span', { class: 'browser-load-chip', hidden: true });
    this.progressBar = h('div', { class: 'browser-progress' });
    nav.append(this.backBtn, this.forwardBtn, this.reloadBtn, addressWrap, this.goBtn, this.loadChip, this.progressBar);
    chrome.append(tabRow, nav);
    this.pagesEl = h('div', { class: 'browser-pages' });
    const status = h('div', { class: 'browser-statusbar' });
    status.innerHTML = `<span class="bs-left">${icon('shield')}<span>真实 Chromium 网页视图 · 音频已静音 · 网页执行与网络不计入逻辑预算，不开放宿主文件系统</span></span><span class="bs-right" data-role="status"></span>`;
    this.statusRight = status.querySelector('[data-role="status"]');
    this.el.append(chrome, this.pagesEl, status);
    // Any copy inside the Chromium view is native page behavior; host shortcuts
    // never listen on text inputs or the guest view.
  }
  currentTab() { return this.tabs.find((t) => t.tabId === this.activeId) || null; }
  _shortUrl(u) {
    try { if (!u || u === 'about:blank') return '新标签页'; const x = new URL(u); return x.hostname.replace(/^www\./, '') + (x.pathname !== '/' ? x.pathname.slice(0, 24) : ''); }
    catch (e) { return String(u || ''); }
  }
  newTab(url = null, opts = {}) {
    const tabId = 'tab-' + (++this.tabSeq);
    const tab = {
      tabId, title: '新标签页', url: url || 'about:blank', requestedUrl: url || 'about:blank',
      loadState: 'loaded', isLoading: false, error: null, ready: false, pendingUrl: null, stopping: false,
      webview: null, pageEl: null, domTab: null, titleEl: null, closeBtn: null, progressTimer: null,
    };
    const domTab = h('div', {
      class: 'browser-tab', testid: 'browser-tab', dataset: { tabId, systemId: this.win.systemId }, attrs: { role: 'tab', 'aria-label': '新标签页', tabindex: 0 },
    });
    const dot = h('span', { class: 'bt-favicon', html: icon('browser') });
    const titleEl = h('span', { class: 'bt-title', text: '新标签页' });
    const closeBtn = h('button', {
      class: 'bt-close', testid: 'browser-close-tab', type: 'button', dataset: { tabId, systemId: this.win.systemId },
      attrs: { 'aria-label': '关闭标签页', title: '关闭标签页' }, html: icon('close'),
    });
    closeBtn.addEventListener('click', (e) => { e.stopPropagation(); this.closeTab(tabId); });
    domTab.append(dot, titleEl, closeBtn);
    domTab.addEventListener('click', (e) => { e.stopPropagation(); this.activateTab(tabId); });
    domTab.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); this.closeTab(tabId); } });
    domTab.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.activateTab(tabId); } });
    tab.domTab = domTab; tab.titleEl = titleEl; tab.closeBtn = closeBtn;
    this.tabsEl.appendChild(domTab);
    const pageEl = h('div', { class: 'browser-page', dataset: { tabId } });
    // Start page shown over about:blank
    const start = h('div', { class: 'browser-start' });
    const startLinks = [
      { label: '哔哩哔哩', url: 'https://www.bilibili.com', sub: 'bilibili.com' },
      { label: '必应搜索', url: 'https://www.bing.com', sub: 'bing.com' },
      { label: '示例站点', url: 'https://example.com', sub: 'example.com' },
    ];
    start.innerHTML = `<div class="browser-start-inner">
      <div class="browser-start-logo">${icon('browser')}</div>
      <div class="browser-start-kicker">NESTED CHROMIUM · 真实网页</div>
      <h2>新标签页</h2>
      <p>在地址栏输入网址或搜索词。网页由真实 Chromium 内核加载，支持脚本、表单、站内搜索与公开视频。</p>
      <div class="browser-quick-links"></div>
      <div class="browser-start-note">${icon('shield')} 每个标签拥有独立页面状态；window.open 的新页面会在本浏览器内新建标签，不会弹出作品之外。</div>
    </div>`;
    const ql = start.querySelector('.browser-quick-links');
    for (const l of startLinks) {
      const b = h('button', { class: 'browser-quick-link', type: 'button', attrs: { 'aria-label': '打开 ' + l.label } });
      b.innerHTML = `<b>${esc(l.label)}</b><small>${esc(l.sub)}</small>`;
      b.addEventListener('click', (e) => { e.stopPropagation(); this.navigate(l.url); });
      ql.appendChild(b);
    }
    tab.startEl = start;
    // Error overlay
    const errEl = h('div', { class: 'browser-error', hidden: true });
    tab.errorEl = errEl;
    // Loading chip
    const chip = h('div', { class: 'browser-loading-chip', hidden: true });
    chip.innerHTML = `<span class="spinner"></span><span>正在加载…</span>`;
    tab.loadingEl = chip;
    // Real Chromium webview. No preload, no Node integration, sandboxed guest.
    const wvEl = document.createElement('webview');
    wvEl.setAttribute('partition', 'persist:nested-browser');
    wvEl.setAttribute('allowpopups', '');
    wvEl.setAttribute('src', 'about:blank');
    wvEl.setAttribute('webpreferences', 'contextIsolation=yes,nodeIntegration=no,sandbox=yes,backgroundThrottling=no');
    wvEl.className = 'browser-webview';
    wvEl.style.width = '100%'; wvEl.style.height = '100%'; wvEl.style.display = 'flex';
    tab.webview = wvEl;
    pageEl.append(start, errEl, chip, wvEl);
    this.pagesEl.appendChild(pageEl);
    tab.pageEl = pageEl;
    this._attachWebview(tab);
    this.tabs.push(tab);
    this._syncTabToOS(tab);
    if (opts.activate !== false) this.activateTab(tabId, { focusAddress: !!opts.focusAddress, silent: !!opts.silent });
    if (url) {
      tab.pendingUrl = url;
      // set state now so inspect() has the target URL immediately
      tab.url = url; tab.requestedUrl = url; tab.loadState = 'loading'; tab.isLoading = true;
      if (tab.ready) this._loadTabUrl(tab, url);
      this._syncTabToOS(tab); this._updateTabDom(tab); this.updateChrome();
    }
    return tab;
  }
  _attachWebview(tab) {
    const wvEl = tab.webview;
    const write = (type, payload) => {
      try { wvEl[type]?.(payload); } catch (e) { /* ignore */ }
    };
    wvEl.addEventListener('dom-ready', () => {
      tab.ready = true;
      try { wvEl.setAudioMuted(true); } catch (e) { /* ignore */ }
      if (tab.pendingUrl) { const u = tab.pendingUrl; tab.pendingUrl = null; this._loadTabUrl(tab, u); }
    });
    wvEl.addEventListener('did-start-loading', () => {
      tab.isLoading = true; tab.stopping = false;
      if (tab.url && tab.url !== 'about:blank') { tab.loadState = 'loading'; tab.error = null; }
      this._updateTabDom(tab); this._syncTabToOS(tab);
      if (tab.tabId === this.activeId) this.updateChrome();
    });
    wvEl.addEventListener('did-stop-loading', () => {
      tab.isLoading = false;
      if (tab.loadState === 'loading') tab.loadState = 'loaded';
      if (tab.loadState === 'failed') tab.loadState = 'failed';
      this._refreshTabFromWebview(tab);
      this._updateTabDom(tab); this._syncTabToOS(tab);
      if (tab.tabId === this.activeId) this.updateChrome();
    });
    wvEl.addEventListener('did-start-navigation', (ev) => {
      if (!ev.isMainFrame) return;
      if (ev.url && ev.url !== 'about:blank') { tab.url = ev.url; tab.requestedUrl = ev.url; tab.loadState = 'loading'; tab.isLoading = true; tab.error = null; tab.stopping = false; tab.pendingUrl = null; }
      else if (ev.url === 'about:blank') { tab.url = 'about:blank'; tab.loadState = 'loaded'; tab.isLoading = false; }
      this._updateTabDom(tab); this._syncTabToOS(tab);
      if (tab.tabId === this.activeId) this.updateChrome();
    });
    wvEl.addEventListener('did-navigate', (ev) => {
      tab.url = ev.url || tab.url; tab.error = null;
      this._refreshTabFromWebview(tab);
      this._updateTabDom(tab); this._syncTabToOS(tab);
      if (tab.tabId === this.activeId) this.updateChrome();
    });
    wvEl.addEventListener('did-navigate-in-page', (ev) => {
      if (!ev.isMainFrame) return;
      tab.url = ev.url || tab.url;
      this._refreshTabFromWebview(tab);
      this._updateTabDom(tab); this._syncTabToOS(tab);
      if (tab.tabId === this.activeId) this.updateChrome();
    });
    wvEl.addEventListener('page-title-updated', (ev) => {
      if (ev.title) tab.title = ev.title;
      this._updateTabDom(tab); this._syncTabToOS(tab);
      if (tab.tabId === this.activeId) this.updateChrome();
    });
    wvEl.addEventListener('did-finish-load', () => {
      tab.isLoading = false;
      this._refreshTabFromWebview(tab);
      if (!tab.error) tab.loadState = 'loaded';
      this._updateTabDom(tab); this._syncTabToOS(tab);
      if (tab.tabId === this.activeId) this.updateChrome();
    });
    wvEl.addEventListener('did-fail-load', (ev) => {
      if (!ev.isMainFrame) return;
      if (ev.errorCode === -3) {
        if (tab.stopping) { tab.loadState = 'stopped'; }
        tab.isLoading = false;
        this._updateTabDom(tab); this._syncTabToOS(tab);
        if (tab.tabId === this.activeId) this.updateChrome();
        return;
      }
      tab.isLoading = false; tab.stopping = false; tab.loadState = 'failed';
      tab.error = { code: ev.errorCode, description: ev.errorDescription || '加载失败', url: ev.validatedURL || tab.requestedUrl || tab.url };
      tab.url = tab.error.url || tab.url;
      this._updateTabDom(tab); this._syncTabToOS(tab);
      if (tab.tabId === this.activeId) this.updateChrome();
    });
    wvEl.addEventListener('render-process-gone', (ev) => {
      tab.loadState = 'failed'; tab.isLoading = false;
      tab.error = { code: ev.details?.reason || 'crashed', description: '网页渲染进程已退出', url: tab.url };
      this._updateTabDom(tab); this._syncTabToOS(tab);
      if (tab.tabId === this.activeId) this.updateChrome();
    });
  }
  _loadTabUrl(tab, url) {
    tab.requestedUrl = url; tab.loadState = 'loading'; tab.isLoading = true; tab.error = null; tab.stopping = false;
    try {
      const p = tab.webview.loadURL(url);
      if (p && p.catch) p.catch((e) => {
        if (tab.loadState !== 'failed') {
          tab.loadState = 'failed'; tab.isLoading = false;
          tab.error = { code: 'loadURL', description: String(e.message || e), url };
          this._updateTabDom(tab); this._syncTabToOS(tab); if (tab.tabId === this.activeId) this.updateChrome();
        }
      });
    } catch (e) {
      tab.loadState = 'failed'; tab.isLoading = false;
      tab.error = { code: 'loadURL', description: String(e.message || e), url };
    }
    this._updateTabDom(tab); this._syncTabToOS(tab);
    if (tab.tabId === this.activeId) this.updateChrome();
  }
  _refreshTabFromWebview(tab) {
    try {
      const u = tab.webview.getURL?.();
      if (u && u !== 'about:blank') tab.url = u;
      const t = tab.webview.getTitle?.();
      if (t) tab.title = t; else if (tab.url === 'about:blank') tab.title = '新标签页';
      tab.canGoBack = !!tab.webview.canGoBack?.();
      tab.canGoForward = !!tab.webview.canGoForward?.();
    } catch (e) { /* ignore */ }
    if (tab.url === 'about:blank') { tab.loadState = 'loaded'; tab.isLoading = false; tab.error = null; }
  }
  _syncTabToOS(tab) {
    this.os.browserTabs.set(tab.tabId, {
      windowId: this.win.id, tabId: tab.tabId, url: tab.url, loadState: tab.loadState,
      title: tab.title, error: tab.error ? `${tab.error.description} (${tab.error.code})` : null,
      systemId: this.win.systemId,
    });
  }
  _updateTabDom(tab) {
    if (!tab.domTab) return;
    const active = tab.tabId === this.activeId;
    tab.domTab.classList.toggle('active', active);
    tab.domTab.classList.toggle('loading', tab.isLoading || tab.loadState === 'loading');
    tab.domTab.classList.toggle('failed', tab.loadState === 'failed');
    tab.domTab.setAttribute('aria-selected', active ? 'true' : 'false');
    const title = tab.title || (tab.url === 'about:blank' ? '新标签页' : this._shortUrl(tab.url));
    tab.titleEl.textContent = title;
    tab.domTab.title = `${title}\n${tab.url || 'about:blank'}`;
    tab.domTab.setAttribute('aria-label', `标签：${title}`);
    if (tab.closeBtn) tab.closeBtn.setAttribute('aria-label', `关闭标签：${title}`);
  }
  activateTab(tabId, opts = {}) {
    const tab = this.tabs.find((t) => t.tabId === tabId);
    if (!tab) return;
    this.activeId = tabId;
    this.os.activeBrowserWindowId = this.win.id;
    for (const t of this.tabs) {
      t.pageEl.classList.toggle('active', t.tabId === tabId);
      t.domTab.classList.toggle('active', t.tabId === tabId);
      // Only the active tab's webview is displayed; inactive tabs keep their
      // live WebContents alive and are restored when selected again.
      t.pageEl.style.display = t.tabId === tabId ? '' : 'none';
    }
    if (tab.url !== 'about:blank' && tab.loadState === 'loaded' && tab.webview) {
      // Webviews hidden with display:none are re-composited when shown again.
      try { tab.webview.style.display = 'flex'; } catch (e) { /* ignore */ }
    }
    this.updateChrome();
    if (opts.focusAddress) setTimeout(() => { try { this.addressInput.focus(); this.addressInput.select(); } catch (e) { /* ignore */ } }, 0);
  }
  closeTab(tabId) {
    const idx = this.tabs.findIndex((t) => t.tabId === tabId);
    if (idx < 0) return;
    const [tab] = this.tabs.splice(idx, 1);
    this.os.browserTabs.delete(tab.tabId);
    if (tab.progressTimer) clearInterval(tab.progressTimer);
    try { tab.webview.remove(); } catch (e) { /* ignore */ }
    try { tab.domTab.remove(); tab.pageEl.remove(); } catch (e) { /* ignore */ }
    if (!this.tabs.length) {
      this.os.removeWindow(this.win, { source: 'last-tab-closed' });
      return;
    }
    if (this.activeId === tabId) {
      const next = this.tabs[Math.min(idx, this.tabs.length - 1)];
      this.activeId = null;
      this.activateTab(next.tabId, {});
    } else this.updateChrome();
  }
  openNewTabFromSite(url) {
    const u = normalizeUrlInput(url) || url;
    const tab = this.newTab(u, { activate: true, silent: true });
    this.systemView?.toast('已在浏览器内新建标签', 'info', `${this._shortUrl(u)}`, 'browser');
    return tab;
  }
  navigate(urlOrInput, opts = {}) {
    const tab = this.currentTab();
    if (!tab) return;
    let url = normalizeUrlInput(urlOrInput);
    if (!url) { this.systemView?.toast('无法访问该地址', 'warning', '仅允许 http/https 与 about:blank'); return; }
    tab.url = url; tab.requestedUrl = url; tab.error = null; tab.stopping = false; tab.title = url === 'about:blank' ? '新标签页' : this._shortUrl(url);
    tab.loadState = url === 'about:blank' ? 'loaded' : 'loading'; tab.isLoading = url !== 'about:blank';
    if (url === 'about:blank') {
      try { tab.webview.loadURL('about:blank'); } catch (e) { /* ignore */ }
    } else if (tab.ready) this._loadTabUrl(tab, url);
    else { tab.pendingUrl = url; tab.pendingUrlIsFull = true; }
    this._updateTabDom(tab); this._syncTabToOS(tab);
    this.updateChrome();
    // Address bar should reflect the actual navigation target.
    this.addressInput.value = url === 'about:blank' ? '' : url;
    this.addressInput.blur();
  }
  goBack() {
    const tab = this.currentTab();
    if (!tab || !tab.webview) return;
    try { tab.webview.goBack(); } catch (e) { /* ignore */ }
  }
  goForward() {
    const tab = this.currentTab();
    if (!tab || !tab.webview) return;
    try { tab.webview.goForward(); } catch (e) { /* ignore */ }
  }
  reloadOrStop() {
    const tab = this.currentTab();
    if (!tab || !tab.webview) return;
    if (tab.isLoading || tab.loadState === 'loading') {
      tab.stopping = true;
      try { tab.webview.stop(); } catch (e) { /* ignore */ }
      tab.isLoading = false; tab.loadState = 'stopped';
      this._updateTabDom(tab); this._syncTabToOS(tab); this.updateChrome();
      setTimeout(() => { tab.stopping = false; }, 500);
      return;
    }
    if (tab.loadState === 'failed' && tab.error?.url) {
      const u = tab.error.url;
      tab.error = null;
      if (u && u !== 'about:blank' && /^https?:/i.test(u)) this.navigate(u);
      else try { tab.webview.reload(); } catch (e) { /* ignore */ }
      return;
    }
    if (tab.url === 'about:blank') { this.addressInput.focus(); return; }
    tab.error = null; tab.loadState = 'loading'; tab.isLoading = true;
    try { tab.webview.reload(); } catch (e) { /* ignore */ }
    this._updateTabDom(tab); this._syncTabToOS(tab); this.updateChrome();
  }
  updateChrome() {
    const tab = this.currentTab();
    for (const t of this.tabs) this._updateTabDom(t);
    if (!tab) return;
    // Address
    if (document.activeElement !== this.addressInput) {
      this.addressInput.value = tab.url === 'about:blank' ? '' : (tab.url || '');
    }
    const loading = !!(tab.isLoading || tab.loadState === 'loading');
    this.backBtn.disabled = !tab.canGoBack;
    this.forwardBtn.disabled = !tab.canGoForward;
    this.reloadBtn.innerHTML = icon(loading ? 'close' : 'refresh');
    this.reloadBtn.classList.toggle('loading', loading);
    const reloadLabel = loading ? '停止加载' : (tab.loadState === 'failed' ? '重试加载' : '重新加载');
    this.reloadBtn.setAttribute('aria-label', reloadLabel); this.reloadBtn.title = reloadLabel;
    this.loadChip.hidden = !loading;
    this.progressBar.classList.toggle('active', loading);
    this.el.classList.toggle('is-loading', loading);
    this.el.classList.toggle('is-failed', tab.loadState === 'failed');
    // tab page overlays
    const blank = tab.url === 'about:blank' && !tab.pendingUrl && tab.loadState !== 'failed';
    tab.startEl.hidden = !blank;
    tab.errorEl.hidden = tab.loadState !== 'failed' || !tab.error;
    tab.loadingEl.hidden = !(loading && tab.url !== 'about:blank');
    if (tab.loadState === 'failed' && tab.error) {
      const desc = tab.error.description || '加载失败';
      let hint = '';
      const code = tab.error.code;
      if (code === -105) hint = '域名无法解析。请检查网址拼写与网络连接。';
      else if (code === -106) hint = '当前无法连接到互联网，请检查网络后重试。';
      else if (code === -7) hint = '连接超时，站点没有及时响应。';
      else if (code === -102) hint = '服务器拒绝了连接。';
      else if (code === -202) hint = '站点的安全证书无效或已过期。';
      else hint = '页面没有成功加载。可以检查网址，或稍后重试。';
      tab.errorEl.innerHTML = `<div class="browser-error-card">
        <div class="be-ico">${icon('warning')}</div>
        <div class="be-kicker">PAGE LOAD FAILED · ${esc(String(code))}</div>
        <h3>无法访问此网站</h3>
        <p class="be-desc">${esc(desc)}</p>
        <p class="be-hint">${esc(hint)}</p>
        <div class="be-url">${esc(tab.error.url || tab.url)}</div>
        <div class="be-actions"><button class="ui-btn primary" type="button" data-act="retry">${icon('refresh')}<span>重新加载</span></button>
        <button class="ui-btn subtle" type="button" data-act="newtab">${icon('plus')}<span>新建标签页</span></button></div>
      </div>`;
      const retry = tab.errorEl.querySelector('[data-act="retry"]');
      if (retry) retry.addEventListener('click', (e) => { e.stopPropagation(); this.reloadOrStop(); });
      const nt = tab.errorEl.querySelector('[data-act="newtab"]');
      if (nt) nt.addEventListener('click', (e) => { e.stopPropagation(); this.newTab(null, { activate: true, focusAddress: true }); });
    }
    this.statusRight.textContent = `${tab.loadState === 'loading' ? '加载中' : tab.loadState === 'failed' ? '加载失败' : tab.loadState === 'stopped' ? '已停止' : '已加载'} · ${tab.url === 'about:blank' ? '新标签页' : this._shortUrl(tab.url)} · ${this.tabs.length} 个标签`;
    this._syncTabToOS(tab);
  }
  onRestored() { this.updateChrome(); }
  onWindowResized() { /* webview is 100% of page container */ }
  onExternalWindowClosed() {}
  tickUi(now, tickCount) {
    // Keep the load indicator alive even if the active page is transitioning.
    if ((tickCount % 12) === 0) {
      const tab = this.currentTab();
      if (tab) {
        if (tab.loadState === 'loading' && tab.loadChip && !tab.loadChip.hidden) {
          const dots = '.'.repeat(1 + ((tickCount / 12) % 3 | 0));
          const span = tab.loadChip.querySelector('span:last-child');
          if (span) span.textContent = '正在加载' + dots;
        }
      }
    }
  }
  async beforeClose() {
    // Closing the browser window releases every guest WebContents.
    return true;
  }
  destroy(force = false) {
    if (this._keyHandler) { document.removeEventListener('keydown', this._keyHandler); this._keyHandler = null; }
    for (const t of this.tabs) {
      this.os.browserTabs.delete(t.tabId);
      try { t.webview.remove(); } catch (e) { /* ignore */ }
    }
    this.tabs = [];
    if (this.os.activeBrowserWindowId === this.win.id) this.os.activeBrowserWindowId = null;
  }
}
