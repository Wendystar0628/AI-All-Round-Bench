'use strict';
// 根系统浏览器：自制界面 + Chromium <webview> 真实浏览。多标签、导航、加载状态、错误重试。
const { el, iconEl } = require('../desktop.js');
const { ipcRenderer } = require('electron');

let tabCounter = 0;

class BrowserApp {
  constructor(os) {
    this.os = os;
    this.win = null;
    this.tabs = [];
    this.active = null;
    ipcRenderer.on('browser-new-window', (e, url) => {
      this.open();
      this.newTab(url);
    });
  }
  reset() {
    for (const t of this.tabs) { if (t.view && t.view.remove) t.view.remove(); }
    this.tabs = []; this.active = null;
    if (this.win) { this.os.desktop.removeWin(this.win); this.win = null; }
  }
  open() {
    if (this.win) { this.os.desktop.focusWin(this.win.id); return; }
    const w = this.os.desktop.createWindow({ appId: 'browser', title: '浏览器', w: 900, h: 620 });
    this.win = w;
    const body = el('div', 'app-body');
    const tabbar = el('div', 'browser-tabs');
    const newTabBtn = el('button', 'nav-btn');
    newTabBtn.dataset.testid = 'browser-new-tab';
    newTabBtn.title = '新建标签';
    newTabBtn.appendChild(iconEl('plus', 15, 'currentColor'));
    newTabBtn.onclick = () => this.newTab('https://www.bilibili.com');
    tabbar.appendChild(newTabBtn);
    const nav = el('div', 'browser-nav');
    const mkNav = (testid, icon, fn, title) => {
      const b = el('button', 'nav-btn');
      b.dataset.testid = testid; b.title = title;
      b.appendChild(iconEl(icon, 16, 'currentColor'));
      b.onclick = fn;
      nav.appendChild(b);
      return b;
    };
    this.backBtn = mkNav('browser-back', 'back', () => this.goBack(), '后退');
    this.fwdBtn = mkNav('browser-forward', 'forward', () => this.goForward(), '前进');
    this.reloadBtn = mkNav('browser-reload', 'reload', () => this.reload(), '刷新');
    this.stopBtn = mkNav('browser-stop', 'x', () => this.stop(), '停止');
    const addr = el('input', 'field browser-address');
    addr.dataset.testid = 'browser-address';
    addr.placeholder = '输入网址，如 https://www.bilibili.com';
    addr.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') this.navigate(addr.value);
    });
    const go = el('button', 'btn small primary');
    go.dataset.testid = 'browser-go'; go.textContent = '前往';
    go.onclick = () => this.navigate(addr.value);
    nav.append(addr, go);
    const view = el('div', 'browser-view');
    const loadbar = el('div', 'loadbar');
    loadbar.style.width = '0%';
    view.appendChild(loadbar);
    body.append(tabbar, nav, view);
    w.contentEl.appendChild(body);
    w._tabbar = tabbar; w._addr = addr; w._view = view; w._loadbar = loadbar; w._newTabBtn = newTabBtn;
    w.onClose = () => this.closeAll();
    this.newTab('https://www.bilibili.com');
  }
  newTab(url) {
    if (!this.win) this.open();
    const id = 'tab' + (++tabCounter);
    const view = document.createElement('webview');
    view.setAttribute('allowpopups', 'false');
    view.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
    view.dataset.tabId = id;
    const tab = { id, url: url || '', title: '新标签', loadState: 'loading', view, error: null, ready: false };
    this.tabs.push(tab);
    this.win._view.appendChild(view);
    this.bindTab(tab);
    this.renderTabs();
    this.activate(id);
    if (url) this.loadUrl(tab, url);
    return tab;
  }
  bindTab(tab) {
    const v = tab.view;
    v.addEventListener('dom-ready', () => { tab.ready = true; this.updateNav(); });
    v.addEventListener('did-start-loading', () => { tab.loadState = 'loading'; tab.error = null; this.updateLoadbar(); this.updateNav(); });
    v.addEventListener('did-stop-loading', () => {
      if (tab.loadState === 'loading') tab.loadState = 'complete';
      this.updateLoadbar(); this.updateNav(); this.renderTabs();
    });
    v.addEventListener('did-navigate', (e) => { tab.url = e.url; this.syncAddr(); this.renderTabs(); });
    v.addEventListener('did-navigate-in-page', (e) => { tab.url = e.url; this.syncAddr(); });
    v.addEventListener('page-title-updated', (e) => { tab.title = e.title; this.renderTabs(); if (this.active === tab.id && this.win) this.os.desktop.setTitle(this.win, e.title + ' · 浏览器'); });
    v.addEventListener('did-fail-load', (e) => {
      if (e.errorCode === -3) return; // aborted
      tab.loadState = 'error';
      tab.error = e.errorDescription || ('错误 ' + e.errorCode);
      this.showError(tab);
      this.updateLoadbar();
    });
    v.addEventListener('new-window', (e) => { this.newTab(e.url); });
  }
  showError(tab) {
    this.clearError();
    const ov = el('div', 'browser-error');
    ov.dataset.testid = 'browser-error';
    const ic = iconEl('alert', 40, '#ff8a94');
    const msg = el('div'); msg.textContent = '页面加载失败：' + (tab.error || '网络错误');
    const urlEl = el('div', 'lbl'); urlEl.textContent = tab.url;
    const retry = el('button', 'btn primary'); retry.textContent = '重试'; retry.dataset.testid = 'browser-retry';
    retry.onclick = () => this.loadUrl(tab, tab.url);
    ov.append(ic, msg, urlEl, retry);
    this.win._view.appendChild(ov);
    this._errorOv = ov;
  }
  clearError() { if (this._errorOv) { this._errorOv.remove(); this._errorOv = null; } }
  loadUrl(tab, url) {
    url = (url || '').trim();
    if (!url) return;
    if (!/^[a-z]+:\/\//i.test(url)) {
      if (/^[\w-]+(\.[\w-]+)+/.test(url)) url = 'https://' + url;
      else url = 'https://www.bing.com/search?q=' + encodeURIComponent(url);
    }
    tab.url = url; tab.loadState = 'loading'; tab.error = null;
    this.clearError();
    try {
      if (tab.ready) tab.view.loadURL(url);
      else tab.view.src = url;
    } catch (e) { tab.loadState = 'error'; tab.error = String(e); this.showError(tab); }
    this.syncAddr(); this.renderTabs();
  }
  navigate(url) { const t = this.activeTab(); if (t) this.loadUrl(t, url); }
  goBack() { const t = this.activeTab(); if (t && t.ready && t.view.canGoBack()) t.view.goBack(); }
  goForward() { const t = this.activeTab(); if (t && t.ready && t.view.canGoForward()) t.view.goForward(); }
  reload() { const t = this.activeTab(); if (t && t.ready) { this.clearError(); t.view.reload(); } }
  stop() { const t = this.activeTab(); if (t && t.ready) t.view.stop(); }
  activeTab() { return this.tabs.find(t => t.id === this.active) || null; }
  activate(id) {
    this.active = id;
    for (const t of this.tabs) t.view.style.display = t.id === id ? '' : 'none';
    this.clearError();
    const t = this.activeTab();
    if (t && t.loadState === 'error') this.showError(t);
    this.syncAddr(); this.renderTabs(); this.updateNav(); this.updateLoadbar();
    if (t && this.win) this.os.desktop.setTitle(this.win, (t.title || '浏览器') + ' · 浏览器');
  }
  closeTab(id) {
    const idx = this.tabs.findIndex(t => t.id === id);
    if (idx < 0) return;
    const t = this.tabs[idx];
    if (t.view && t.view.remove) t.view.remove();
    this.tabs.splice(idx, 1);
    if (this.active === id) {
      const next = this.tabs[idx] || this.tabs[idx - 1] || null;
      this.active = next ? next.id : null;
      if (next) this.activate(next.id);
    }
    if (!this.tabs.length) { this.closeAll(); return; }
    this.renderTabs(); this.syncAddr();
  }
  closeAll() {
    for (const t of this.tabs) if (t.view && t.view.remove) t.view.remove();
    this.tabs = []; this.active = null;
    if (this.win) { const w = this.win; this.win = null; this.os.desktop.removeWin(w); }
  }
  syncAddr() { const t = this.activeTab(); if (this.win && this.win._addr) this.win._addr.value = t ? t.url : ''; }
  updateNav() {
    const t = this.activeTab();
    if (!this.backBtn) return;
    this.backBtn.disabled = !t || !t.ready || !t.view.canGoBack();
    this.fwdBtn.disabled = !t || !t.ready || !t.view.canGoForward();
  }
  updateLoadbar() {
    if (!this.win || !this.win._loadbar) return;
    const t = this.activeTab();
    this.win._loadbar.style.width = t && t.loadState === 'loading' ? '70%' : '0%';
  }
  renderTabs() {
    if (!this.win) return;
    const bar = this.win._tabbar;
    bar.querySelectorAll('.browser-tab').forEach(x => x.remove());
    for (const t of this.tabs) {
      const tab = el('div', 'browser-tab' + (t.id === this.active ? ' active' : ''));
      tab.dataset.testid = 'browser-tab';
      tab.dataset.tabId = t.id;
      const title = el('span', 'bt-title');
      title.textContent = t.loadState === 'loading' ? '加载中…' : (t.title || t.url || '新标签');
      const close = el('button', 'bt-close');
      close.dataset.testid = 'browser-close-tab';
      close.dataset.tabId = t.id;
      close.appendChild(iconEl('x', 11, 'currentColor'));
      close.onclick = e => { e.stopPropagation(); this.closeTab(t.id); };
      tab.append(title, close);
      tab.onclick = () => this.activate(t.id);
      bar.insertBefore(tab, this.win._newTabBtn);
    }
  }
  tabsInfo() {
    if (!this.win) return [];
    return this.tabs.map(t => ({ windowId: 'outer:' + this.win.id, tabId: t.id, url: t.url, loadState: t.loadState }));
  }
}

module.exports = { BrowserApp };
