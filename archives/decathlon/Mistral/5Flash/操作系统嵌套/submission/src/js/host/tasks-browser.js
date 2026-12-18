/* Nested OS — 任务管理器 + 浏览器 */
(function () {
'use strict';
const Host = window.Host;
const { Icons, FS, WM, Notifications, UI, Settings } = Host;
const Apps = Host.Apps;

// ================= 任务管理器 =================
Apps.register({
  appId: 'tasks', name: '任务管理器', icon: Icons.get('tasks'), keywords: 'task manager 进程 性能 预算 配额',
  launch() {
    const content = document.createElement('div');
    content.style.cssText = 'display:flex;flex-direction:column;height:100%;';
    const body = document.createElement('div');
    body.style.cssText = 'flex:1;overflow-y:auto;padding:10px 14px;display:flex;flex-direction:column;gap:14px;';
    content.appendChild(body);

    function section(title, testid) {
      const h = document.createElement('div');
      h.textContent = title;
      h.style.cssText = 'font-size:13px;font-weight:bold;color:var(--accent);border-bottom:1px solid var(--border);padding-bottom:5px;display:flex;align-items:center;gap:8px;';
      if (testid) h.dataset.testid = testid;
      body.appendChild(h);
      return h;
    }

    // 系统资源
    section('系统资源与配额');
    const resBox = document.createElement('div');
    resBox.style.cssText = 'display:flex;flex-direction:column;gap:8px;font-size:12px;';
    body.appendChild(resBox);

    function quotaRow(label, key, testid, min, max, step, suffix) {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:10px;';
      const lab = document.createElement('span'); lab.className = 'dim'; lab.style.width = '130px'; lab.textContent = label;
      const input = document.createElement('input');
      input.type = 'number'; input.min = min; input.max = max; input.step = step;
      input.value = Settings.data[key];
      input.style.width = '110px';
      input.dataset.testid = testid;
      const val = document.createElement('span'); val.className = 'dim';
      input.addEventListener('change', () => {
        const v = parseFloat(input.value);
        if (isFinite(v)) { Settings.set(key, v); renderRes(); }
      });
      row.appendChild(lab); row.appendChild(input); row.appendChild(val);
      resBox.appendChild(row);
      return { input, val };
    }
    const budgetRow = quotaRow('每逻辑步总预算', 'rootBudget', 'tasks-budget', 1000, 1000000, 1000, ' 指令单位/步');
    const memRow = quotaRow('内存配额', 'memQuota', 'tasks-memory', 100000, 100000000, 100000, ' 字节');
    const storageRow = quotaRow('存储配额', 'storageQuota', 'tasks-storage', 100000, 500000000, 100000, ' 字节');

    const usageLine = document.createElement('div');
    usageLine.className = 'dim';
    usageLine.style.fontSize = '11.5px';
    resBox.appendChild(usageLine);

    function renderRes() {
      budgetRow.val.textContent = '当前设置 ' + Settings.data.rootBudget;
      memRow.val.textContent = '已用约 ' + Host.formatSize(Host.memUsage ? Host.memUsage() : 0);
      storageRow.val.textContent = '已用 ' + Host.formatSize(FS.usage()) + ' / ' + Host.formatSize(Settings.data.storageQuota);
      usageLine.textContent = '逻辑步长 50 毫秒 · 根系统时钟 ' + (Host.rootClock ? (Host.rootClock() / 1000).toFixed(1) : '0') + ' 秒 · 预算按指令单位计量，逐级拨付给承载进程';
    }

    // 进程列表
    section('进程');
    const procTable = document.createElement('div');
    procTable.style.cssText = 'display:flex;flex-direction:column;gap:3px;font-size:12px;';
    body.appendChild(procTable);

    function renderProcs() {
      procTable.innerHTML = '';
      const header = document.createElement('div');
      header.style.cssText = 'display:grid;grid-template-columns:1.6fr 0.8fr 0.9fr 0.9fr 0.9fr 1.4fr;gap:6px;padding:4px 6px;color:var(--text-dim);font-size:11px;border-bottom:1px solid var(--border);';
      header.innerHTML = '<span>名称</span><span>类型</span><span>状态</span><span>本步消耗</span><span>内存</span><span>操作</span>';
      procTable.appendChild(header);

      // 根系统应用（窗口）
      for (const w of WM.windows) {
        const row = procRow(w.title, '应用', w.minimized ? '最小化' : (WM.focusedId === w.id ? '前台' : '运行'), '—', '—', [
          { label: w.minimized ? '恢复' : '最小化', fn: () => w.minimized ? WM.restore(w) : WM.minimize(w) },
          { label: '结束', fn: () => WM.closeWindow(w), danger: true }
        ]);
        procTable.appendChild(row);
      }
      // 根系统 Nexus 程序
      if (Host.RootPrograms) {
        for (const p of Host.RootPrograms.list()) {
          const row = procRow(p.name, '自定义进程', p.state, String(p.stepsLastTick || 0), Host.formatSize(p.memUsed || 0), [
            { label: p.state === 'suspended' ? '继续' : '挂起', fn: () => Host.RootPrograms.suspendResume(p.pid) },
            { label: '结束', fn: () => Host.RootPrograms.kill(p.pid), danger: true }
          ], 'pid-' + p.pid);
          procTable.appendChild(row);
        }
      }
      // 直属子系统承载进程
      if (Host.Carriers) {
        for (const c of Host.Carriers.list()) {
          const stats = Host.Carriers.stats(c.id);
          const row = procRow(c.id + '（承载进程）', '子系统', c.state, String(stats.lastTick || 0) + ' / 上限 ' + c.grantCap,
            Host.formatSize(stats.memUsed || 0), [
              { label: c.state === 'paused' ? '继续' : '暂停', fn: () => Host.Carriers.pauseResume(c.id) },
              { label: '聚焦', fn: () => Host.Carriers.focusSystem(c.id) },
              { label: '结束', fn: () => Host.Carriers.close(c.id), danger: true }
            ], 'carrier-' + c.id);
          row.style.background = 'rgba(199,146,234,0.07)';
          procTable.appendChild(row);
          // 内核自身与内部工作读数
          const sub = document.createElement('div');
          sub.style.cssText = 'font-size:11px;color:var(--text-dim);padding:2px 6px 4px 18px;';
          sub.textContent = '├ 内核自身 ' + (stats.kernelSelf || 0) + ' 单位 · 内部工作 ' + (stats.kernelChild || 0) + ' 单位 · 虚拟时钟 ' + (stats.clock !== undefined ? (stats.clock / 1000).toFixed(1) + 's' : '?') +
            (stats.error ? ' · 错误: ' + stats.error : '');
          procTable.appendChild(sub);
        }
      }
      // 浏览器网页视图单独列出
      if (Host.Browser && Host.Browser.listViews) {
        const views = Host.Browser.listViews();
        if (views.length) {
          const sep = document.createElement('div');
          sep.style.cssText = 'font-size:11px;color:var(--text-dim);padding:6px 6px 2px;border-top:1px dashed var(--border);margin-top:4px';
          sep.textContent = '浏览器网页视图（由 Chromium 执行，不计入自定义指令读数）';
          procTable.appendChild(sep);
          for (const v of views) {
            procTable.appendChild(procRow(v.url || '(新标签页)', '网页视图', v.loadState, '—', '—', [
              { label: '关闭', fn: () => Host.Browser.closeTab(v.windowId, v.tabId), danger: true }
            ]));
          }
        }
      }
    }

    function procRow(name, type, state, workload, mem, actions, testid) {
      const row = document.createElement('div');
      row.style.cssText = 'display:grid;grid-template-columns:1.6fr 0.8fr 0.9fr 0.9fr 0.9fr 1.4fr;gap:6px;padding:4px 6px;align-items:center;border-radius:6px;';
      row.dataset.testid = testid || 'tasks-row';
      const cells = [name, type, state, workload, mem];
      cells.forEach((text, i) => {
        const s = document.createElement('span');
        s.textContent = text;
        s.style.overflow = 'hidden'; s.style.textOverflow = 'ellipsis'; s.style.whiteSpace = 'nowrap';
        if (i === 2) {
          s.className = 'badge ' + (state === 'running' || state === '前台' ? 'ok' : state === 'error' || state === '异常' ? 'err' : state === 'paused' || state === 'suspended' || state === '最小化' ? 'warn' : '');
        }
        row.appendChild(s);
      });
      const act = document.createElement('span');
      act.style.cssText = 'display:flex;gap:4px;';
      for (const a of actions) {
        const b = document.createElement('button');
        b.textContent = a.label;
        b.style.cssText = 'padding:1px 8px;font-size:11px' + (a.danger ? ';color:var(--danger)' : '');
        b.addEventListener('click', () => { a.fn(); setTimeout(refresh, 60); });
        act.appendChild(b);
      }
      row.appendChild(act);
      return row;
    }

    // 子系统拨付上限
    section('子系统拨付上限');
    const grantBox = document.createElement('div');
    grantBox.style.cssText = 'display:flex;flex-direction:column;gap:6px;font-size:12px;';
    body.appendChild(grantBox);
    function renderGrants() {
      grantBox.innerHTML = '';
      const carriers = Host.Carriers ? Host.Carriers.list() : [];
      if (!carriers.length) {
        grantBox.innerHTML = '<span class="dim">尚无直属子系统。在桌面右键选择「新建子系统」创建。</span>';
        return;
      }
      for (const c of carriers) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:8px;';
        const lab = document.createElement('span'); lab.textContent = c.id; lab.style.width = '70px';
        const input = document.createElement('input');
        input.type = 'number'; input.min = 500; input.max = 1000000; input.step = 500;
        input.value = c.grantCap;
        input.style.width = '100px';
        input.dataset.testid = 'tasks-grant';
        input.dataset.targetSystemId = c.id;
        input.addEventListener('change', () => {
          const v = parseInt(input.value, 10);
          if (isFinite(v)) Host.Carriers.setGrant(c.id, v);
        });
        const hint = document.createElement('span'); hint.className = 'dim'; hint.textContent = '指令单位/逻辑步';
        row.appendChild(lab); row.appendChild(input); row.appendChild(hint);
        grantBox.appendChild(row);
      }
    }

    function refresh() { renderRes(); renderProcs(); renderGrants(); }
    refresh();
    const interval = setInterval(refresh, 1000);
    const win = WM.createWindow({
      appId: 'tasks', title: '任务管理器', icon: Icons.get('tasks'),
      w: 780, h: 560, contentEl: content,
      onClose: () => { clearInterval(interval); return true; }
    });
    return win;
  }
});

// ================= 浏览器 =================
const Browser = Host.Browser = {
  tabs: [], // {windowId, tabId, webview, url, title, loadState}
  _tabCounter: 1,
  listViews() {
    return this.tabs.map(t => ({ windowId: t.windowId, tabId: t.tabId, url: t.url, title: t.title, loadState: t.loadState }));
  },
  closeTab(windowId, tabId) {
    const win = WM.getWindow(windowId);
    if (win && win.data && win.data.browserCloseTab) win.data.browserCloseTab(tabId);
  },
  notifyChanged() { if (Host.onBrowserChange) Host.onBrowserChange(); }
};

Apps.register({
  appId: 'browser', name: '浏览器', icon: Icons.get('browser'), keywords: 'browser web 网页 上网 Chromium',
  launch(args) {
    const content = document.createElement('div');
    content.style.cssText = 'display:flex;flex-direction:column;height:100%;background:#0a0e14;';

    // 标签栏
    const tabBar = document.createElement('div');
    tabBar.style.cssText = 'display:flex;align-items:center;gap:2px;padding:4px 6px 0;background:rgba(255,255,255,0.03);overflow-x:auto;';
    content.appendChild(tabBar);
    // 工具栏
    const toolbar = document.createElement('div');
    toolbar.className = 'toolbar';
    toolbar.style.padding = '5px 8px';
    const backBtn = document.createElement('button'); backBtn.textContent = '←'; backBtn.dataset.testid = 'browser-back'; backBtn.title = '后退';
    const fwdBtn = document.createElement('button'); fwdBtn.textContent = '→'; fwdBtn.dataset.testid = 'browser-forward'; fwdBtn.title = '前进';
    const reloadBtn = document.createElement('button'); reloadBtn.textContent = '⟳'; reloadBtn.dataset.testid = 'browser-reload'; reloadBtn.title = '刷新';
    const stopBtn = document.createElement('button'); stopBtn.textContent = '✕'; stopBtn.title = '停止加载';
    const addrInput = document.createElement('input');
    addrInput.dataset.testid = 'browser-address';
    addrInput.style.flex = '1';
    addrInput.placeholder = '输入网址，如 https://www.bilibili.com';
    const goBtn = document.createElement('button'); goBtn.textContent = '转到'; goBtn.dataset.testid = 'browser-go'; goBtn.className = 'primary';
    const newTabBtn = document.createElement('button'); newTabBtn.textContent = '＋ 标签页'; newTabBtn.dataset.testid = 'browser-new-tab';
    toolbar.appendChild(backBtn); toolbar.appendChild(fwdBtn); toolbar.appendChild(reloadBtn); toolbar.appendChild(stopBtn);
    toolbar.appendChild(addrInput); toolbar.appendChild(goBtn); toolbar.appendChild(newTabBtn);
    content.appendChild(toolbar);
    // 加载状态条
    const loadBar = document.createElement('div');
    loadBar.style.cssText = 'height:2px;background:transparent;transition:background 0.2s;';
    content.appendChild(loadBar);
    // 웹view 容器
    const viewWrap = document.createElement('div');
    viewWrap.style.cssText = 'flex:1;position:relative;overflow:hidden;background:#fff;';
    content.appendChild(viewWrap);
    // 状态栏
    const status = document.createElement('div');
    status.className = 'statusbar';
    content.appendChild(status);

    const win = WM.createWindow({
      appId: 'browser', title: '浏览器', icon: Icons.get('browser'),
      w: 980, h: 640, contentEl: content,
      onClose: () => {
        for (const t of Browser.tabs.filter(t => t.windowId === win.id)) {
          try { t.webview.remove(); } catch (e) {}
        }
        Browser.tabs = Browser.tabs.filter(t => t.windowId !== win.id);
        Browser.notifyChanged();
        return true;
      }
    });

    const localTabs = [];
    let activeTab = null;

    function normalizeUrl(input) {
      let u = input.trim();
      if (!u) return null;
      if (!/^[a-zA-Z]+:\/\//.test(u)) {
        if (/^[\w-]+(\.[\w-]+)+/.test(u)) u = 'https://' + u;
        else u = 'https://www.bing.com/search?q=' + encodeURIComponent(u);
      }
      return u;
    }

    function createTab(url, activate) {
      const tabId = 'tab-' + (Browser._tabCounter++);
      const webview = document.createElement('webview');
      webview.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:none;background:#fff;';
      webview.setAttribute('webpreferences', 'backgroundThrottling=no, sandbox=yes, contextIsolation=yes, nodeIntegration=no');
      webview.setAttribute('allowpopups', 'true');
      webview.dataset.tabId = tabId;
      viewWrap.appendChild(webview);
      const tab = { windowId: win.id, tabId, webview, url: url || '', title: '新标签页', loadState: 'idle', el: null, closeEl: null };
      localTabs.push(tab);
      Browser.tabs.push(tab);

      // 标签按钮
      const el = document.createElement('div');
      el.dataset.testid = 'browser-tab';
      el.dataset.tabId = tabId;
      el.style.cssText = 'display:flex;align-items:center;gap:6px;padding:5px 10px;font-size:12px;border-radius:7px 7px 0 0;cursor:default;max-width:200px;background:rgba(255,255,255,0.04);color:var(--text-dim);';
      const titleSpan = document.createElement('span');
      titleSpan.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;';
      titleSpan.textContent = tab.title;
      const closeBtn = document.createElement('span');
      closeBtn.dataset.testid = 'browser-close-tab';
      closeBtn.textContent = '×';
      closeBtn.style.cssText = 'padding:0 4px;border-radius:4px;';
      closeBtn.addEventListener('click', (e) => { e.stopPropagation(); closeTab(tab); });
      el.appendChild(titleSpan); el.appendChild(closeBtn);
      el.addEventListener('click', () => activateTab(tab));
      tabBar.insertBefore(el, newTabBtn);
      tab.el = el; tab.titleSpan = titleSpan; tab.closeEl = closeBtn;

      // webview 事件
      webview.addEventListener('did-start-loading', () => { tab.loadState = 'loading'; updateLoadUI(); Browser.notifyChanged(); });
      webview.addEventListener('did-stop-loading', () => { tab.loadState = 'loaded'; updateLoadUI(); Browser.notifyChanged(); });
      webview.addEventListener('did-fail-load', (e) => {
        if (e.errorCode === -3) return; // 中止的加载忽略
        tab.loadState = 'error';
        tab.errorText = e.errorDescription || ('错误 ' + e.errorCode);
        showErrorPage(tab);
        updateLoadUI();
        Browser.notifyChanged();
      });
      webview.addEventListener('page-title-updated', (e) => {
        tab.title = e.title || tab.url;
        titleSpan.textContent = tab.title;
        if (activeTab === tab) { WM.setTitle(win, tab.title + ' — 浏览器'); addrInput.value = tab.url; }
        Browser.notifyChanged();
      });
      webview.addEventListener('did-navigate', (e) => { tab.url = e.url; if (activeTab === tab) addrInput.value = e.url; Browser.notifyChanged(); });
      webview.addEventListener('did-navigate-in-page', (e) => { tab.url = e.url; if (activeTab === tab) addrInput.value = e.url; Browser.notifyChanged(); });
      webview.addEventListener('new-window', (e) => {
        // 网页打开的新页面在浏览器内部处理
        e.preventDefault();
        try {
          const guest = e.detail && e.detail.guest;
          if (guest) guest.destroy();
        } catch (err) {}
        createTab(e.url, true);
      });
      webview.addEventListener('will-navigate', (e) => { tab.url = e.url; });
      webview.addEventListener('context-menu', (e) => e.preventDefault());

      if (url) webview.src = url;
      else showHomePage(tab);
      if (activate !== false) activateTab(tab);
      Browser.notifyChanged();
      return tab;
    }

    function showHomePage(tab) {
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
        body{background:#0d1117;color:#e8edf5;font-family:"Microsoft YaHei UI",sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0}
        h1{font-weight:200;font-size:34px;margin-bottom:6px}
        .sub{color:#9aa8bd;font-size:13px;margin-bottom:26px}
        .box{display:flex;gap:8px;width:460px}
        input{flex:1;padding:10px 14px;border-radius:8px;border:1px solid #2a3547;background:#161c28;color:#e8edf5;font-size:14px;outline:none}
        button{padding:10px 18px;border-radius:8px;border:none;background:#2a7fa8;color:#fff;font-size:14px;cursor:pointer}
        .links{margin-top:26px;display:flex;gap:14px;font-size:13px}
        a{color:#4fc3f7;text-decoration:none;cursor:pointer}
        </style></head><body>
        <h1>Nested 浏览器</h1>
        <div class="sub">由 Chromium 内核驱动的真实网页浏览 · 界面自制</div>
        <div class="box"><input id="q" placeholder="输入网址或搜索内容"><button onclick="go()">转到</button></div>
        <div class="links">
          <a onclick="location.href='https://www.bilibili.com'">bilibili</a>
          <a onclick="location.href='https://www.baidu.com'">百度</a>
          <a onclick="location.href='https://www.bing.com'">Bing</a>
          <a onclick="location.href='https://developer.mozilla.org'">MDN</a>
        </div>
        <script>function go(){const v=document.getElementById('q').value;location.href=/^[a-z]+:\/\//.test(v)?v:(v.includes('.')?'https://'+v:'https://www.bing.com/search?q='+encodeURIComponent(v))}</script>
        </body></html>`;
      tab.webview.src = 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
      tab.url = '';
      tab.title = '新标签页';
      tab.loadState = 'loaded';
    }

    function showErrorPage(tab) {
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
        body{background:#0d1117;color:#e8edf5;font-family:"Microsoft YaHei UI",sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0}
        h1{font-size:22px;color:#e05a5a} p{color:#9aa8bd;font-size:13px;max-width:480px;text-align:center;line-height:1.7}
        button{margin-top:18px;padding:9px 22px;border-radius:8px;border:1px solid #4fc3f7;background:#2a7fa8;color:#fff;font-size:13px;cursor:pointer}
        </style></head><body>
        <h1>网页加载失败</h1>
        <p>${escapeHtml(tab.errorText || '网络错误')}<br>地址：${escapeHtml(tab.url)}</p>
        <button onclick="location.reload()">重试</button>
        </body></html>`;
      tab.webview.src = 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
    }
    function escapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

    function activateTab(tab) {
      activeTab = tab;
      for (const t of localTabs) {
        t.webview.style.display = t === tab ? 'block' : 'none';
        t.el.style.background = t === tab ? 'rgba(79,195,247,0.15)' : 'rgba(255,255,255,0.04)';
        t.el.style.color = t === tab ? 'var(--text)' : 'var(--text-dim)';
      }
      addrInput.value = tab.url || '';
      WM.setTitle(win, (tab.title || '浏览器') + ' — 浏览器');
      status.textContent = tab.loadState === 'loading' ? '正在加载…' : (tab.loadState === 'error' ? '加载失败' : '就绪');
      updateLoadUI();
    }

    function closeTab(tab) {
      const i = localTabs.indexOf(tab);
      if (i < 0) return;
      localTabs.splice(i, 1);
      Browser.tabs = Browser.tabs.filter(t => t !== tab);
      tab.el.remove();
      try { tab.webview.remove(); } catch (e) {}
      if (activeTab === tab) {
        activeTab = null;
        if (localTabs.length) activateTab(localTabs[Math.min(i, localTabs.length - 1)]);
      }
      if (!localTabs.length) createTab(null, true);
      Browser.notifyChanged();
    }

    function updateLoadUI() {
      if (!activeTab) return;
      if (activeTab.loadState === 'loading') {
        loadBar.style.background = 'var(--accent)';
        status.textContent = '正在加载 ' + (activeTab.url || '') + ' …';
      } else if (activeTab.loadState === 'error') {
        loadBar.style.background = 'var(--danger)';
        status.textContent = '加载失败：' + (activeTab.errorText || '') + '（可点击刷新重试）';
      } else {
        loadBar.style.background = 'transparent';
        status.textContent = '就绪 · ' + (activeTab.url || '起始页');
      }
    }

    function navigate(input) {
      if (!activeTab) return;
      const url = normalizeUrl(input);
      if (!url) return;
      activeTab.url = url;
      activeTab.webview.src = url;
      addrInput.value = url;
    }

    goBtn.addEventListener('click', () => navigate(addrInput.value));
    addrInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') navigate(addrInput.value); });
    backBtn.addEventListener('click', () => { if (activeTab && activeTab.webview.canGoBack()) activeTab.webview.goBack(); });
    fwdBtn.addEventListener('click', () => { if (activeTab && activeTab.webview.canGoForward()) activeTab.webview.goForward(); });
    reloadBtn.addEventListener('click', () => { if (activeTab) { if (activeTab.loadState === 'error') navigate(activeTab.url); else activeTab.webview.reload(); } });
    stopBtn.addEventListener('click', () => { if (activeTab) activeTab.webview.stop(); });
    newTabBtn.addEventListener('click', () => createTab(null, true));

    win.data.browserCloseTab = (tabId) => {
      const t = localTabs.find(t => t.tabId === tabId);
      if (t) closeTab(t);
    };

    createTab(args && args.url ? args.url : null, true);
    return win;
  }
});

})();
