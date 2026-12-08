/* 浏览器：复用 Chromium 内核（<webview>），界面（标签栏、地址栏、导航按钮、加载状态）自制。
   网页由 Chromium 执行，按真实时间与网络运行，不开放宿主文件系统与 Node.js，不纳入虚拟时间与快照。*/
(function (G) {
'use strict';
const { h, ico, btn } = G.NOSDom;
const HOME = 'data:text/html;charset=utf-8,' + encodeURIComponent('<!doctype html><meta charset="utf-8"><title>新标签页</title><body style="margin:0;font-family:Microsoft YaHei UI,sans-serif;background:linear-gradient(160deg,#1c2a55,#0b1020);color:#dfe7ff;display:flex;align-items:center;justify-content:center;height:100vh"><div style="text-align:center"><div style="font-size:30px;font-weight:700;margin-bottom:6px">Nested OS 浏览器</div><div style="opacity:.7;margin-bottom:26px">在地址栏输入网址或搜索词，回车即可真实联网浏览</div><div style="display:flex;gap:14px;justify-content:center"><a style="color:#fff;background:#2f8cff;padding:12px 22px;border-radius:10px;text-decoration:none" href="https://www.bilibili.com">哔哩哔哩</a><a style="color:#fff;background:#19b394;padding:12px 22px;border-radius:10px;text-decoration:none" href="https://www.baidu.com">百度</a><a style="color:#fff;background:#8b5cf6;padding:12px 22px;border-radius:10px;text-decoration:none" href="https://zh.wikipedia.org">维基百科</a></div></div></body>');
let tabCounter = 0, browserCounter = 0;
function normalize(v) { v = v.trim(); if (!v) return HOME; if (/^[a-z]+:\/\//i.test(v) || v.startsWith('data:') || v.startsWith('about:')) return v; if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(v) || /^localhost(:\d+)?/.test(v)) return 'https://' + v; return 'https://www.baidu.com/s?wd=' + encodeURIComponent(v); }

class BrowserApp {
  constructor(desk, win, opts) { this.desk = desk; this.win = win; this.tabs = []; this.cur = null; this.id = ++browserCounter; this.startUrl = opts.url; }
  mount(body) {
    body.classList.add('col'); this.body = body;
    const N = (tid, lb, icon, fn) => h('button', { class: 'btn icon', tid, aria: lb, title: lb, onclick: fn }, ico(icon, 15));
    this.addr = h('input', { class: 'in', style: 'flex:1;height:30px;border-radius:15px;padding:0 14px', tid: 'browser-address', aria: '地址栏', placeholder: '输入网址或搜索词', onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter') this.go(this.addr.value); }, onfocus: (e) => e.target.select() });
    this.bBack = N('browser-back', '后退', 'back', () => this.cur && this.cur.wv.canGoBack() && this.cur.wv.goBack()); this.bFwd = N('browser-forward', '前进', 'fwd', () => this.cur && this.cur.wv.canGoForward() && this.cur.wv.goForward());
    this.bReload = N('browser-reload', '刷新', 'reload', () => this.reloadOrStop()); this.bGo = N('browser-go', '转到', 'search', () => this.go(this.addr.value));
    this.tabBar = h('div', { class: 'tabs', style: 'background:#dfe4f1;padding-top:6px;gap:3px', tid: 'browser-tabs', aria: '标签栏' }); this.prog = h('div', { style: 'height:3px;background:var(--acc);width:0;transition:width .25s' }); this.errBar = h('div', { style: 'display:none;background:#fdecec;color:#b91c1c;padding:6px 12px;align-items:center;gap:10px', tid: 'browser-error', aria: '加载失败' });
    this.view = h('div', { class: 'grow', style: 'position:relative;background:#fff' });
    body.append(this.tabBar, h('div', { class: 'toolbar', style: 'gap:6px' }, this.bBack, this.bFwd, this.bReload, this.addr, this.bGo), this.prog, this.errBar, this.view);
    this.newTab(this.startUrl || HOME);
    G.nosHost.onNewTab && !G.NOSBrowserHooked && (G.NOSBrowserHooked = true, G.nosHost.onNewTab((p) => { for (const w of G.NOS.desk.windows) if (w.appId === 'browser') { const t = w.app.tabs.find((x) => x.wcid === p.id); if (t) { w.app.newTab(p.url); return; } } const bw = G.NOS.desk.windows.find((w) => w.appId === 'browser'); if (bw) bw.app.newTab(p.url); }));
  }
  tabCount() { return this.tabs.length; }
  inspectTabs() { return this.tabs.map((t) => ({ windowId: this.win.id, tabId: t.id, url: t.url, loadState: t.state, title: t.title, active: t === this.cur })); }
  newTab(url) {
    const id = 'bt' + (++tabCounter); const wv = document.createElement('webview'); wv.setAttribute('partition', 'persist:nosbrowser'); wv.setAttribute('allowpopups', 'false'); wv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:none'; wv.setAttribute('src', normalize(url || HOME));
    const t = { id, wv, url: normalize(url || HOME), title: '新标签页', state: 'loading', wcid: null, el: null }; this.tabs.push(t); this.view.appendChild(wv);
    wv.addEventListener('dom-ready', () => { try { t.wcid = wv.getWebContentsId(); } catch (e) { } });
    wv.addEventListener('did-start-loading', () => { t.state = 'loading'; t.err = null; this.sync(t); });
    wv.addEventListener('did-stop-loading', () => { if (t.state !== 'failed') t.state = 'loaded'; this.sync(t); });
    wv.addEventListener('did-navigate', (e) => { t.url = e.url; this.sync(t); }); wv.addEventListener('did-navigate-in-page', (e) => { if (e.isMainFrame) { t.url = e.url; this.sync(t); } });
    wv.addEventListener('page-title-updated', (e) => { t.title = e.title; this.sync(t); }); wv.addEventListener('page-favicon-updated', (e) => { t.icon = e.favicons && e.favicons[0]; this.renderTabs(); });
    wv.addEventListener('did-fail-load', (e) => { if (e.errorCode === -3 || !e.isMainFrame) return; t.state = 'failed'; t.err = e.errorDescription + '（' + e.errorCode + '）'; this.sync(t); });
    wv.addEventListener('render-process-gone', () => { t.state = 'failed'; t.err = '网页渲染进程已退出'; this.sync(t); });
    this.select(t); return t;
  }
  select(t) { this.cur = t; for (const x of this.tabs) x.wv.style.display = (x === t && !this.hidden) ? 'flex' : 'none'; this.renderTabs(); this.sync(t, true); }
  closeTab(t) { const i = this.tabs.indexOf(t); if (i < 0) return; try { t.wv.stop(); } catch (e) { } t.wv.remove(); this.tabs.splice(i, 1); if (!this.tabs.length) { this.win.close(); return; } if (this.cur === t) this.select(this.tabs[Math.min(i, this.tabs.length - 1)]); else this.renderTabs(); }
  renderTabs() {
    this.tabBar.textContent = ''; for (const t of this.tabs) this.tabBar.appendChild(h('div', { class: 'tab' + (t === this.cur ? ' on' : ''), tid: 'browser-tab', 'd-tab-id': t.id, 'd-load-state': t.state, aria: t.title, style: 'display:flex;gap:6px;align-items:center;max-width:200px;cursor:pointer', onclick: () => this.select(t) }, t.state === 'loading' ? h('span', { class: 'dim', text: '⟳' }) : ico('globe', 13), h('span', { style: 'overflow:hidden;white-space:nowrap;text-overflow:ellipsis;max-width:130px', text: t.title }), h('button', { class: 'btn icon', style: 'width:18px;height:18px;border:0;background:none;padding:0', tid: 'browser-close-tab', 'd-tab-id': t.id, aria: '关闭标签', onclick: (e) => { e.stopPropagation(); this.closeTab(t); } }, ico('close', 11))));
    this.tabBar.appendChild(h('button', { class: 'btn icon', tid: 'browser-new-tab', aria: '新建标签页', title: '新建标签页', onclick: () => this.newTab(HOME), style: 'margin:2px 4px' }, ico('plus', 14)));
  }
  sync(t, force) {
    this.renderTabs(); if (t !== this.cur) return; if (document.activeElement !== this.addr || force) this.addr.value = t.url.startsWith('data:') ? '' : t.url; this.win.setTitle('浏览器 · ' + t.title);
    this.prog.style.width = t.state === 'loading' ? '70%' : (t.state === 'failed' ? '100%' : '0'); this.prog.style.background = t.state === 'failed' ? '#ef4444' : 'var(--acc)'; this.bReload.firstChild.replaceWith(ico(t.state === 'loading' ? 'close' : 'reload', 15)); this.bReload.title = t.state === 'loading' ? '停止加载' : '刷新';
    this.errBar.style.display = t.state === 'failed' ? 'flex' : 'none'; if (t.state === 'failed') { this.errBar.textContent = ''; this.errBar.append(h('b', { text: '无法加载网页' }), h('span', { text: t.err || '网络错误' }), btn('重试', () => { t.state = 'loading'; t.wv.reload(); this.sync(t); }, { cls: 'p', tid: 'browser-retry' })); }
    try { this.bBack.disabled = !t.wv.canGoBack(); this.bFwd.disabled = !t.wv.canGoForward(); } catch (e) { }
  }
  go(v) { const t = this.cur; if (!t) return; const u = normalize(v); t.state = 'loading'; t.url = u; try { t.wv.loadURL(u).catch(() => { }); } catch (e) { t.wv.setAttribute('src', u); } this.sync(t); }
  reloadOrStop() { const t = this.cur; if (!t) return; if (t.state === 'loading') { t.wv.stop(); t.state = 'loaded'; this.sync(t); } else { t.state = 'loading'; t.wv.reload(); this.sync(t); } }
  onHide() { this.hidden = true; } onShow() { this.hidden = false; if (this.cur) this.select(this.cur); }
  focus() { }
  destroy() { for (const t of this.tabs) { try { t.wv.stop(); } catch (e) { } t.wv.remove(); } this.tabs = []; }
}
G.NOSApps = G.NOSApps || { classes: {} }; G.NOSApps.classes.browser = BrowserApp;
})(window);
