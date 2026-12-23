// 浏览器：自绘的标签、地址栏与导航界面；网页由 Chromium 网页视图呈现（无宿主访问权限）。
import { h, icon, button } from '../desktop/dom.js';

const SEARCH = 'https://cn.bing.com/search?q=';
const LINKS = [
  ['哔哩哔哩', 'https://www.bilibili.com/', '#fb7299'],
  ['必应搜索', 'https://cn.bing.com/', '#2a7fd4'],
  ['维基百科', 'https://zh.wikipedia.org/', '#6b6f7a'],
  ['MDN 文档', 'https://developer.mozilla.org/zh-CN/', '#3b3f8f'],
  ['知乎', 'https://www.zhihu.com/', '#1772f6'],
  ['百度', 'https://www.baidu.com/', '#4e6ef2'],
];

export function toUrl(text) {
  const t = String(text).trim();
  if (!t) return null;
  if (/^(https?|data):/i.test(t) || t === 'about:blank') return t;
  if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)/.test(t)) return 'http://' + t;
  if (/^[^\s/]+\.[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(t)) return 'https://' + t;
  return SEARCH + encodeURIComponent(t);
}

const instances = new Set();
let tabSeq = 1;
let openHooked = false;

export default {
  id: 'browser', name: '浏览器', icon: 'browser', desc: '访问真实网页', width: 980, height: 620, minW: 440, minH: 320,
  mount(ctx) {
    const { os, win } = ctx;
    if (!openHooked) {
      openHooked = true;
      // 网页请求打开的新页面：在来源所在的浏览器窗口里开新标签
      window.host.onBrowserOpen(({ url, from }) => {
        for (const inst of instances) if (inst.owns(from)) return inst.newTab(url);
        os.wm.launch('browser', { url });
      });
      os.browserViews = () => [...instances].flatMap((i) => i.tabs());
    }
    const tabs = [];
    let active = null;

    const strip = h('div', { class: 'tab-strip', role: 'tablist' });
    const newBtn = button('', { testid: 'browser-new-tab', icon: 'plus', title: '新建标签页', class: 'tab-new', onclick: () => newTab() });
    const back = button('', { testid: 'browser-back', icon: 'back', title: '后退', onclick: () => active?.view?.goBack() });
    const fwd = button('', { testid: 'browser-forward', icon: 'forward', title: '前进', onclick: () => active?.view?.goForward() });
    const reload = button('', { testid: 'browser-reload', icon: 'refresh', title: '刷新', onclick: () => doReload() });
    const stop = button('', { testid: 'browser-stop', icon: 'close', title: '停止加载', onclick: () => active?.view?.stop() });
    const address = h('input', { class: 'field address', 'data-testid': 'browser-address', 'aria-label': '地址或搜索内容', placeholder: '输入网址或搜索内容', spellcheck: 'false' });
    const go = button('前往', { testid: 'browser-go', primary: true, onclick: () => navigate(address.value) });
    const progress = h('div', { class: 'load-bar' });
    const stage = h('div', { class: 'web-stage' });
    ctx.body.append(h('div', { class: 'app-col browser' },
      h('div', { class: 'tab-bar' }, strip, newBtn),
      h('div', { class: 'toolbar' }, back, fwd, reload, stop, address, go),
      progress, stage));

    const homePage = () => {
      const search = h('input', { class: 'field home-search', placeholder: '搜索或输入网址', 'aria-label': '主页搜索', 'data-testid': 'browser-home-search' });
      search.addEventListener('keydown', (e) => { if (e.key === 'Enter') navigate(search.value); });
      return h('div', { class: 'home-page' },
        h('div', { class: 'home-mark' }, icon('browser', 44)),
        h('h2', { text: '新标签页' }),
        search,
        h('div', { class: 'home-links' }, LINKS.map(([name, url, color]) => h('button', { type: 'button', class: 'home-link', 'data-testid': 'browser-link', 'data-value': url, onclick: () => navigate(url) },
          h('i', { style: { background: color }, text: name[0] }), h('span', { text: name })))));
    };

    function newTab(url) {
      const tab = { id: 't' + tabSeq++, url: '', title: '新标签页', loadState: 'blank', view: null, page: h('div', { class: 'web-page' }), failed: null };
      tab.button = h('div', { class: 'tab', role: 'tab', 'data-testid': 'browser-tab', 'data-tab-id': tab.id, tabindex: '0' });
      tab.fav = h('span', { class: 'tab-fav' }, icon('browser', 13));
      tab.label = h('span', { class: 'tab-title', text: tab.title });
      const close = button('', { testid: 'browser-close-tab', icon: 'close', title: '关闭标签页', class: 'tab-close', iconSize: 10, attrs: { 'data-tab-id': tab.id }, onclick: (e) => { e.stopPropagation(); closeTab(tab); } });
      tab.button.append(tab.fav, tab.label, close);
      tab.button.addEventListener('click', () => select(tab));
      tab.button.addEventListener('auxclick', (e) => { if (e.button === 1) closeTab(tab); });
      tab.page.append(homePage());
      tabs.push(tab);
      strip.append(tab.button);
      stage.append(tab.page);
      select(tab);
      if (url) load(tab, url);
      else setTimeout(() => address.focus(), 0);
      return tab;
    }

    function select(tab) {
      active = tab;
      for (const t of tabs) {
        t.button.classList.toggle('active', t === tab);
        t.button.setAttribute('aria-selected', t === tab ? 'true' : 'false');
        t.page.classList.toggle('active', t === tab);
      }
      address.value = tab.url;
      sync();
    }

    function closeTab(tab) {
      const i = tabs.indexOf(tab);
      if (i < 0) return;
      tabs.splice(i, 1);
      tab.button.remove();
      tab.page.remove(); // 移除网页视图即释放其进程
      if (!tabs.length) { ctx.close(); return; }
      if (active === tab) select(tabs[Math.min(i, tabs.length - 1)]);
      else sync();
    }

    function sync() {
      const t = active;
      if (!t) return;
      const v = t.view && t.ready ? t.view : null;
      back.disabled = !v || !v.canGoBack();
      fwd.disabled = !v || !v.canGoForward();
      reload.disabled = !t.url;
      stop.disabled = t.loadState !== 'loading';
      progress.classList.toggle('on', t.loadState === 'loading');
      ctx.setTitle('浏览器 · ' + t.title);
      if (document.activeElement !== address) address.value = t.url;
      for (const x of tabs) {
        x.label.textContent = x.title;
        x.button.title = x.title + (x.url ? '\n' + x.url : '');
        x.button.setAttribute('data-load-state', x.loadState);
        x.button.classList.toggle('loading', x.loadState === 'loading');
      }
    }

    function showFailure(tab, url, message) {
      tab.failed?.remove();
      tab.failed = h('div', { class: 'web-failed', 'data-testid': 'browser-error' },
        icon('warn', 40), h('h3', { text: '页面打不开' }), h('code', { text: url }), h('p', { text: message }),
        button('重试', { primary: true, icon: 'refresh', testid: 'browser-retry', onclick: () => load(tab, url) }));
      tab.page.append(tab.failed);
    }

    function load(tab, url) {
      tab.url = url;
      tab.failed?.remove();
      tab.failed = null;
      tab.loadState = 'loading';
      if (!tab.view) {
        tab.page.textContent = '';
        const v = document.createElement('webview');
        v.setAttribute('partition', 'persist:browser');
        v.setAttribute('allowpopups', 'true');
        v.setAttribute('src', url);
        v.setAttribute('data-tab-id', tab.id);
        tab.view = v;
        tab.ready = false;
        v.addEventListener('dom-ready', () => { tab.ready = true; tab.wcid = v.getWebContentsId(); sync(); });
        v.addEventListener('did-start-loading', () => { tab.loadState = 'loading'; sync(); });
        v.addEventListener('did-stop-loading', () => { if (tab.loadState !== 'failed') tab.loadState = 'loaded'; sync(); });
        v.addEventListener('page-title-updated', (e) => { tab.title = e.title; sync(); });
        v.addEventListener('page-favicon-updated', (e) => {
          const src = e.favicons?.[0];
          if (!src) return;
          const img = h('img', { src, alt: '', width: 13, height: 13 });
          img.addEventListener('error', () => tab.fav.replaceChildren(icon('browser', 13)));
          tab.fav.replaceChildren(img);
        });
        const nav = (e) => {
          if (e.isMainFrame === false) return;
          tab.url = e.url;
          sync();
        };
        v.addEventListener('did-navigate', (e) => { tab.failed?.remove(); tab.failed = null; if (tab.loadState === 'failed') tab.loadState = 'loading'; nav(e); });
        v.addEventListener('did-navigate-in-page', nav);
        v.addEventListener('did-fail-load', (e) => {
          if (!e.isMainFrame || e.errorCode === -3) return; // -3 为主动中止
          tab.loadState = 'failed';
          tab.url = e.validatedURL || tab.url;
          showFailure(tab, tab.url, e.errorDescription + '（' + e.errorCode + '）');
          sync();
        });
        v.addEventListener('render-process-gone', () => { tab.loadState = 'failed'; showFailure(tab, tab.url, '网页进程已退出'); sync(); });
        v.addEventListener('focus', () => os.wm.focus(win));
        tab.page.append(v);
      } else if (tab.ready) {
        tab.view.loadURL(url).catch(() => {});
      } else {
        tab.view.setAttribute('src', url);
      }
      sync();
    }

    function navigate(text) {
      const url = toUrl(text);
      if (!url) return;
      address.value = url;
      address.blur();
      load(active, url);
    }

    function doReload() {
      if (!active) return;
      if (active.loadState === 'failed') load(active, active.url);
      else if (active.view && active.ready) active.view.reload();
      else if (active.url) load(active, active.url);
    }

    address.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); navigate(address.value); }
      else if (e.key === 'Escape') { address.value = active.url; address.blur(); }
    });
    address.addEventListener('focus', () => address.select());
    ctx.body.addEventListener('keydown', (e) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === 't') { e.preventDefault(); newTab(); }
      else if (ctrl && e.key.toLowerCase() === 'w') { e.preventDefault(); closeTab(active); }
      else if (ctrl && e.key.toLowerCase() === 'l') { e.preventDefault(); address.focus(); }
      else if (e.key === 'F5') { e.preventDefault(); doReload(); }
    });

    const inst = {
      newTab,
      owns: (wcid) => tabs.some((t) => t.wcid === wcid),
      tabs: () => tabs.map((t) => ({ windowId: win.id, tabId: t.id, url: t.url, title: t.title, loadState: t.loadState })),
      open: (args) => { if (args.url) newTab(args.url); },
      focus: () => {},
    };
    instances.add(inst);
    ctx.onClose(() => instances.delete(inst));
    newTab(ctx.args.url);
    return inst;
  },
};
