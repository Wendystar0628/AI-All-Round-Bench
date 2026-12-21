/* 根系统 Chromium 浏览器：复用现成的 Chromium 内核（<webview>），界面自制。
 * 支持多标签、地址栏、前进后退刷新停止、加载状态、站内浏览与搜索；
 * 网页打开的新页面在浏览器内部处理；关闭标签或浏览器时释放网页视图。
 * 外部网页不纳入自定义系统的虚拟时间与共享资源，也不向网页开放宿主文件系统与 Node.js。 */
(function (root) {
  'use strict';
  const UI = root.UI;
  const h = UI.h;

  const HOME = 'about:blank';

  function normalize(input) {
    const t = String(input).trim();
    if (!t) return HOME;
    if (/^[a-z]+:\/\//i.test(t)) return t;
    if (/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(t)) return 'https://' + t;
    return 'https://www.bing.com/search?q=' + encodeURIComponent(t);
  }

  class BrowserApp {
    static open(wm, opts) {
      const k = wm.k;
      const native = { path: '/apps/browser', mem: () => 0, slice: () => 0, suspend() { }, resume() { }, onEnd() { } };
      const st = { tabs: [], active: -1, seq: 1 };
      const body = h('div', { class: 'browser' });
      const tabsEl = h('div', { class: 'browser-tabs' });
      const addr = h('input', { class: 'input grow', 'data-testid': 'browser-address', placeholder: '输入网址或搜索内容' });
      const bar = h('div', { class: 'browser-bar' });
      const view = h('div', { class: 'browser-view' });
      const status = h('div', { class: 'browser-status' });
      body.appendChild(tabsEl); body.appendChild(bar); body.appendChild(view); body.appendChild(status);
      const win = wm.createWindow({ app: 'browser', title: '浏览器', icon: 'browser', w: 1080, h: 680, native, minW: 520, minH: 320 });
      win.content.appendChild(body);
      native.pid = win.native.pid;
      win.browserState = st;

      const nb = (tid, label, fn, title) => { const b = h('button', { class: 'btn', 'data-testid': tid, text: label, title: title || label, onclick: (e) => { e.stopPropagation(); fn(); } }); bar.appendChild(b); return b; };
      nb('browser-back', '←', () => goBack(), '后退');
      nb('browser-forward', '→', () => goForward(), '前进');
      nb('browser-reload', '⟳', () => reload(), '刷新');
      nb('browser-stop', '✕', () => stopLoad(), '停止加载');
      bar.appendChild(addr);
      nb('browser-go', '转到', () => navigate(addr.value), '转到');
      nb('browser-home', '主页', () => navigate(HOME), '主页');
      addr.addEventListener('mousedown', (e) => e.stopPropagation());
      addr.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') navigate(addr.value); });

      function mkWebview(tab) {
        const wv = document.createElement('webview');
        wv.setAttribute('nodeintegration', 'false');
        wv.setAttribute('contextisolation', 'true');
        wv.setAttribute('allowpopups', 'false');
        wv.setAttribute('webpreferences', 'contextIsolation=yes,nodeIntegration=no,webSecurity=yes');
        wv.setAttribute('partition', 'persist:nested-browser');
        wv.setAttribute('disablewebsecurity', 'false');
        wv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;';
        wv.addEventListener('did-start-loading', () => { tab.loading = true; tab.loadState = 'loading'; render(); });
        wv.addEventListener('did-stop-loading', () => { tab.loading = false; tab.loadState = 'complete'; render(); });
        wv.addEventListener('did-navigate', (e) => { tab.url = e.url; tab.canBack = wv.canGoBack(); tab.canFwd = wv.canGoForward(); render(); });
        wv.addEventListener('did-navigate-in-page', (e) => { tab.url = e.url; render(); });
        wv.addEventListener('page-title-updated', (e) => { tab.title = e.title || tab.url; render(); });
        wv.addEventListener('did-fail-load', (e) => {
          if (e.errorCode === -3) return;
          tab.loading = false; tab.loadState = 'failed'; tab.err = '加载失败：' + (e.errorDescription || e.errorCode);
          render();
        });
        wv.addEventListener('new-window', (e) => { e.preventDefault(); newTab(e.url); });
        wv.addEventListener('dom-ready', () => { tab.canBack = wv.canGoBack(); tab.canFwd = wv.canGoForward(); });
        return wv;
      }

      function newTab(url) {
        const tab = { id: st.seq++, url: url || HOME, title: '新标签页', loading: false, loadState: 'idle', canBack: false, canFwd: false, err: null, wv: null };
        tab.wv = mkWebview(tab);
        view.appendChild(tab.wv);
        st.tabs.push(tab);
        st.active = st.tabs.length - 1;
        if (url) tab.wv.setAttribute('src', url);
        render();
        return tab;
      }
      function closeTab(i) {
        const tab = st.tabs[i];
        if (!tab) return;
        try { if (tab.wv.stop) tab.wv.stop(); } catch (e) { }
        if (tab.wv.parentNode) tab.wv.parentNode.removeChild(tab.wv);
        try { tab.wv = null; } catch (e) { }
        st.tabs.splice(i, 1);
        if (st.active >= st.tabs.length) st.active = st.tabs.length - 1;
        if (!st.tabs.length) { wm.close(win.id, true); return; }
        render();
      }
      function cur() { return st.tabs[st.active]; }
      function navigate(u) {
        const tab = cur();
        if (!tab) return;
        tab.err = null;
        tab.url = normalize(u);
        tab.wv.setAttribute('src', tab.url);
        render();
      }
      function goBack() { const t = cur(); if (t && t.wv.canGoBack()) t.wv.goBack(); }
      function goForward() { const t = cur(); if (t && t.wv.canGoForward()) t.wv.goForward(); }
      function reload() { const t = cur(); if (t) t.wv.reload(); }
      function stopLoad() { const t = cur(); if (t && t.wv.stop) t.wv.stop(); }

      function render() {
        tabsEl.textContent = '';
        st.tabs.forEach((tab, i) => {
          const el = h('div', { class: 'browser-tab' + (i === st.active ? ' active' : ''), 'data-testid': 'browser-tab', 'data-tab-id': String(tab.id), title: tab.title }, [
            h('span', { class: 'tt', text: (tab.loading ? '⏳ ' : '') + (tab.title || '新标签页') }),
            h('button', { class: 'x', 'data-testid': 'browser-close-tab', 'data-tab-id': String(tab.id), text: '×' })
          ]);
          el.addEventListener('click', (e) => { e.stopPropagation(); st.active = i; render(); });
          el.children[1].addEventListener('click', (e) => { e.stopPropagation(); closeTab(i); });
          tabsEl.appendChild(el);
        });
        const nt = h('button', { class: 'browser-newtab', 'data-testid': 'browser-new-tab', text: '+', title: '新建标签' });
        nt.addEventListener('click', (e) => { e.stopPropagation(); newTab(HOME); });
        tabsEl.appendChild(nt);
        st.tabs.forEach((tab, i) => { tab.wv.style.display = i === st.active ? 'block' : 'none'; });
        const t = cur();
        if (t) {
          if (document.activeElement !== addr) addr.value = t.url === HOME ? '' : t.url;
          status.textContent = '';
          status.appendChild(h('span', { text: t.loading ? '正在加载…' : (t.err ? t.err : '加载完成') }));
          status.appendChild(h('span', { text: t.url }));
          if (t.err) status.appendChild(h('button', { class: 'btn', 'data-testid': 'browser-retry', text: '重试', onclick: () => navigate(t.url) }));
          wm.setTitle(win.id, '浏览器 · ' + (t.title || t.url));
        }
      }

      win.onClose = () => {
        for (const tab of st.tabs) {
          try { if (tab.wv && tab.wv.stop) tab.wv.stop(); } catch (e) { }
          if (tab.wv && tab.wv.parentNode) tab.wv.parentNode.removeChild(tab.wv);
        }
        st.tabs = [];
        return true;
      };
      newTab(opts.url || HOME);
      return win;
    }
  }

  root.BrowserApp = BrowserApp;
})(typeof window !== 'undefined' ? window : globalThis);
