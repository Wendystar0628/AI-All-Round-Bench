/* 根系统 Chromium 浏览器：自制界面 + <webview>（Electron 内嵌 Chromium）。 */
(function () {
  'use strict';
  class BrowserApp {
    constructor(win) { this.win = win; this.tabs = []; this.active = -1; this.seq = 1; }
    mount(body) {
      this.root = document.createElement('div');
      this.root.className = 'browser';
      this.tabBar = document.createElement('div'); this.tabBar.className = 'browser-tabs';
      this.toolbar = document.createElement('div'); this.toolbar.className = 'browser-toolbar';
      this.view = document.createElement('div'); this.view.className = 'browser-view';
      const mk = (t, id, fn) => { const b = document.createElement('button'); b.className = 'btn'; b.textContent = t; b.dataset.testid = id; b.addEventListener('click', fn); return b; };
      this.toolbar.appendChild(mk('←', 'browser-back', () => this.webview() && this.webview().goBack()));
      this.toolbar.appendChild(mk('→', 'browser-forward', () => this.webview() && this.webview().goForward()));
      this.toolbar.appendChild(mk('⟳', 'browser-reload', () => this.webview() && this.webview().reload()));
      this.toolbar.appendChild(mk('⏹', 'browser-stop', () => this.webview() && this.webview().stop()));
      this.addr = document.createElement('input'); this.addr.className = 'input'; this.addr.dataset.testid = 'browser-address';
      this.addr.placeholder = '输入网址，回车访问…';
      this.addr.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.navigate(this.addr.value); e.stopPropagation(); });
      this.toolbar.appendChild(this.addr);
      this.toolbar.appendChild(mk('访问', 'browser-go', () => this.navigate(this.addr.value)));
      this.toolbar.appendChild(mk('＋', 'browser-new-tab', () => this.newTab('https://www.bilibili.com')));
      this.root.appendChild(this.tabBar); this.root.appendChild(this.toolbar); this.root.appendChild(this.view);
      body.appendChild(this.root);
      this.newTab('https://www.bilibili.com');
    }
    webview() { const t = this.tabs[this.active]; return t && t.view; }
    newTab(url) {
      const id = this.seq++;
      const tab = document.createElement('div');
      tab.className = 'browser-tab'; tab.dataset.testid = 'browser-tab'; tab.dataset.tabId = id;
      const title = document.createElement('span'); title.className = 't'; title.textContent = '新标签页';
      const x = document.createElement('button'); x.className = 'btn'; x.dataset.testid = 'browser-close-tab'; x.textContent = '✕';
      x.addEventListener('click', (e) => { e.stopPropagation(); this.closeTab(id); });
      tab.appendChild(title); tab.appendChild(x);
      tab.addEventListener('click', () => this.activate(id));
      this.tabBar.appendChild(tab);
      const wv = document.createElement('webview');
      wv.setAttribute('src', url);
      wv.style.display = 'none';
      wv.addEventListener('page-title-updated', (e) => { title.textContent = e.title; });
      wv.addEventListener('did-navigate', (e) => { if (this.tabs[this.active] && this.tabs[this.active].id === id) this.addr.value = e.url; });
      wv.addEventListener('did-navigate-in-page', (e) => { if (this.tabs[this.active] && this.tabs[this.active].id === id) this.addr.value = e.url; });
      wv.addEventListener('did-start-loading', () => { this.loading = true; });
      wv.addEventListener('did-stop-loading', () => { this.loading = false; });
      wv.addEventListener('did-fail-load', (e) => {
        if (e.errorCode !== -3) window.UI && window.UI.toast('加载失败: ' + e.errorDescription + '（可重试）');
      });
      this.view.appendChild(wv);
      this.tabs.push({ id, tab, view: wv, title, url });
      this.activate(id);
    }
    closeTab(id) {
      const i = this.tabs.findIndex(t => t.id === id);
      if (i < 0) return;
      const t = this.tabs[i];
      t.view.remove(); t.tab.remove();
      this.tabs.splice(i, 1);
      if (this.active === i) this.activate(this.tabs.length ? this.tabs[Math.max(0, i - 1)].id : -1);
      if (!this.tabs.length) this.newTab('https://www.bilibili.com');
    }
    activate(id) {
      this.active = this.tabs.findIndex(t => t.id === id);
      this.tabs.forEach((t, i) => { t.tab.classList.toggle('active', i === this.active); t.view.style.display = i === this.active ? 'block' : 'none'; });
      const t = this.tabs[this.active];
      if (t) this.addr.value = t.url || '';
    }
    navigate(v) {
      let url = v.trim();
      if (!url) return;
      if (!/^https?:\/\//.test(url)) url = 'https://' + url;
      const t = this.tabs[this.active];
      if (t) { t.url = url; t.view.setAttribute('src', url); }
    }
    unmount() { for (const t of this.tabs) t.view.remove(); this.tabs = []; }
  }
  window.BrowserApp = BrowserApp;
})();
