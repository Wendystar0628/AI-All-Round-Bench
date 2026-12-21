/* 根系统浏览器：多标签页、地址栏、前进后退、Chromium <webview> 网页视图 */
(function () {
  'use strict';
  var NOS = window.NOS;
  var Shell = NOS.Shell;
  var el = Shell.el;

  var wins = [];
  var HOME = 'https://www.bilibili.com/';
  var SEARCH = 'https://www.bing.com/search?q=';

  function isUrl(s) {
    return /^https?:\/\//i.test(s) || (/^[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(s) && s.indexOf(' ') < 0);
  }
  function normalize(s) {
    s = String(s || '').trim();
    if (!s) return HOME;
    if (isUrl(s)) return /^https?:\/\//i.test(s) ? s : 'https://' + s;
    return SEARCH + encodeURIComponent(s);
  }

  function tabBar(win) {
    var bar = el('div', 'toolbar');
    bar.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;';
    return bar;
  }

  function build(win, body, opts) {
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.setAttribute('data-testid', 'browser');

    var bar = el('div', 'toolbar');
    var bBack = el('button', 'btn', '←'); bBack.setAttribute('data-testid', 'browser-back'); bBack.title = '后退';
    var bFwd = el('button', 'btn', '→'); bFwd.setAttribute('data-testid', 'browser-forward'); bFwd.title = '前进';
    var bReload = el('button', 'btn', '⟳'); bReload.setAttribute('data-testid', 'browser-reload'); bReload.title = '刷新';
    var bHome = el('button', 'btn', '⌂'); bHome.setAttribute('data-testid', 'browser-home'); bHome.title = '首页';
    var addr = el('input', 'ipt');
    addr.setAttribute('data-testid', 'browser-address');
    addr.style.cssText = 'flex:1;min-width:200px;height:28px;';
    addr.placeholder = '输入网址或搜索内容';
    var bGo = el('button', 'btn primary', '前往'); bGo.setAttribute('data-testid', 'browser-go');
    var bNewTab = el('button', 'btn', '＋ 新标签'); bNewTab.setAttribute('data-testid', 'browser-new-tab');
    [bBack, bFwd, bReload, bHome, addr, bGo, bNewTab].forEach(function (b) { bar.appendChild(b); });

    var tabsEl = el('div', '');
    tabsEl.style.cssText = 'display:flex;gap:4px;padding:4px 8px;background:#eef1f8;border-bottom:1px solid #d9dfee;overflow-x:auto;';
    var status = el('div', 'statusbar');
    var stText = el('span', '', '就绪');
    stText.setAttribute('data-testid', 'browser-status');
    status.appendChild(stText);

    var stack = el('div', '');
    stack.style.cssText = 'flex:1;position:relative;background:#fff;overflow:hidden;';
    body.appendChild(bar); body.appendChild(tabsEl); body.appendChild(stack); body.appendChild(status);

    var W = { win: win, tabs: [], active: 0, addr: addr, tabsEl: tabsEl, stack: stack, stText: stText };
    wins.push(W);

    function makeTab(url) {
      var view = document.createElement('webview');
      view.setAttribute('data-testid', 'browser-webview');
      view.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;display:none;';
      view.setAttribute('allowpopups', 'true');
      view.setAttribute('partition', 'persist:nos-browser');
      var T = { view: view, url: url, title: '新标签页', loading: true, canBack: false, canFwd: false };
      view.addEventListener('did-start-loading', function () { T.loading = true; render(); });
      view.addEventListener('did-stop-loading', function () { T.loading = false; render(); });
      view.addEventListener('did-navigate', function (e) { T.url = e.url; T.canBack = view.canGoBack(); T.canFwd = view.canGoForward(); render(); });
      view.addEventListener('did-navigate-in-page', function (e) { T.url = e.url; render(); });
      view.addEventListener('page-title-set', function (e) { T.title = e.title || T.title; render(); });
      view.addEventListener('did-fail-load', function (e) {
        if (e.errorCode === -3) return;
        T.loading = false;
        T.title = '无法加载';
        render();
        stText.textContent = '无法加载 ' + (e.validatedURL || T.url) + '（错误 ' + e.errorCode + '）';
      });
      view.addEventListener('new-window', function (e) { newTab(e.url); });
      stack.appendChild(view);
      view.src = url;
      W.tabs.push(T);
      W.active = W.tabs.length - 1;
      render();
      return T;
    }
    function newTab(url) { return makeTab(url || HOME); }
    function closeTab(i) {
      var T = W.tabs[i];
      if (!T) return;
      if (T.view.parentNode) T.view.parentNode.removeChild(T.view);
      W.tabs.splice(i, 1);
      if (!W.tabs.length) makeTab(HOME);
      W.active = Math.max(0, Math.min(W.active, W.tabs.length - 1));
      render();
    }
    function cur() { return W.tabs[W.active]; }

    function render() {
      tabsEl.innerHTML = '';
      W.tabs.forEach(function (T, i) {
        var d = el('div', '', (T.loading ? '⟳ ' : '') + (T.title || '新标签页').slice(0, 18));
        d.setAttribute('data-testid', 'browser-tab');
        d.setAttribute('data-tab-index', String(i));
        d.setAttribute('data-url', T.url);
        d.style.cssText = 'padding:4px 10px;border-radius:8px 8px 0 0;font-size:12px;cursor:pointer;white-space:nowrap;' +
          (i === W.active ? 'background:#fff;color:#1c2540;font-weight:600;' : 'background:#dfe4f1;color:#5a6785;');
        d.onclick = function () { W.active = i; render(); };
        var x = el('span', '', ' ×');
        x.style.cssText = 'opacity:.6;margin-left:4px;';
        x.onclick = function (e) { e.stopPropagation(); closeTab(i); };
        d.appendChild(x);
        tabsEl.appendChild(d);
      });
      var T2 = cur();
      if (!T2) return;
      W.tabs.forEach(function (t, i) { t.view.style.display = i === W.active ? 'block' : 'none'; });
      if (document.activeElement !== addr) addr.value = T2.url;
      stText.textContent = (T2.loading ? '加载中… ' : '已加载 ') + T2.url;
      if (win.titleEl) win.titleEl.textContent = '浏览器 — ' + (T2.title || '新标签页');
    }

    bBack.onclick = function () { var T = cur(); if (T && T.view.canGoBack()) T.view.goBack(); };
    bFwd.onclick = function () { var T = cur(); if (T && T.view.canGoForward()) T.view.goForward(); };
    bReload.onclick = function () { var T = cur(); if (T) T.view.reload(); };
    bHome.onclick = function () { var T = cur(); if (T) T.view.loadURL(HOME); };
    bGo.onclick = function () { var T = cur(); if (T) { T.url = normalize(addr.value); T.view.loadURL(T.url); } };
    bNewTab.onclick = function () { newTab(HOME); };
    addr.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { bGo.onclick(); e.preventDefault(); }
      e.stopPropagation();
    });

    win.onClose = function () {
      var i = wins.indexOf(W);
      if (i >= 0) wins.splice(i, 1);
    };
    makeTab(opts && opts.url ? opts.url : HOME);
    return W;
  }

  Shell.apps.browser = {
    title: '浏览器', icon: '🌐', w: 1040, h: 660,
    build: function (win, body, opts) { build(win, body, opts); }
  };

  NOS.Browser = {
    inspect: function () {
      return wins.map(function (W) {
        return {
          windowId: W.win.id, appId: 'browser',
          tabs: W.tabs.map(function (T) {
            var url = T.url;
            try { if (T.view.getURL) url = T.view.getURL() || url; } catch (e) { }
            var title = T.title;
            try { if (T.view.getTitle) title = T.view.getTitle() || title; } catch (e) { }
            return { url: url, title: title, loading: !!T.loading };
          }),
          activeTab: W.active
        };
      });
    },
    open: function (url) { Shell.launch('browser', { url: url }); }
  };
})();
