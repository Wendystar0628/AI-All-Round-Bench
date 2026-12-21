/* 随时可打开的简体中文操作说明，以及根系统中打开场景资源文件时的提示窗口。 */
(function (root) {
  'use strict';
  const UI = root.UI;
  const h = UI.h;

  class HelpApp {
    static open(wm, opts) {
      const k = wm.k;
      const body = h('div', { class: 'scroll', style: 'height:100%;padding:1rem 1.4rem;line-height:1.7;user-select:text;-webkit-user-select:text;' });
      const win = wm.createWindow({ app: 'help', title: '操作说明', icon: 'file', w: 860, h: 620, minW: 420, minH: 300 });
      win.content.appendChild(body);
      const text = k.read('/Documents/操作说明.md') || '（缺少操作说明文件）';
      // 轻量 Markdown 渲染
      const lines = String(text).split('\n');
      let inCode = false;
      for (const ln of lines) {
        if (ln.trim().startsWith('```')) { inCode = !inCode; continue; }
        if (inCode) { body.appendChild(h('pre', { style: 'margin:0;background:#100d19;padding:0.1rem 0.6rem;font-family:Consolas,monospace;font-size:0.85rem;white-space:pre-wrap;', text: ln })); continue; }
        if (ln.startsWith('# ')) body.appendChild(h('h2', { style: 'margin:1rem 0 0.4rem;', text: ln.slice(2) }));
        else if (ln.startsWith('## ')) body.appendChild(h('h3', { style: 'margin:0.9rem 0 0.3rem;color:var(--accent-2);', text: ln.slice(3) }));
        else if (ln.startsWith('### ')) body.appendChild(h('h4', { style: 'margin:0.7rem 0 0.2rem;', text: ln.slice(4) }));
        else if (ln.startsWith('- ')) body.appendChild(h('div', { style: 'padding-left:1rem;', text: '· ' + ln.slice(2) }));
        else if (ln.trim() === '') body.appendChild(h('div', { style: 'height:0.4rem;' }));
        else body.appendChild(h('div', { text: ln }));
      }
      return win;
    }
  }

  // 根系统没有三维播放器：场景资源文件在子系统的播放器中打开
  class PlayerHostApp {
    static open(wm, opts) {
      const k = wm.k;
      const body = h('div', { class: 'scroll', style: 'height:100%;padding:1rem;' });
      const win = wm.createWindow({ app: 'player', title: '场景资源 · ' + (opts.path || ''), icon: 'player', w: 640, h: 460 });
      win.content.appendChild(body);
      body.appendChild(h('h3', { text: '三维场景资源' }));
      body.appendChild(h('p', { class: 'muted', text: '场景资源是纯数据文件，由子系统的「三维场景播放器」运行。根系统不提供播放器。' }));
      body.appendChild(h('p', { class: 'muted', text: '可以在文件管理器中把它拖进任意子系统的文件管理器窗口，再用播放器打开。' }));
      body.appendChild(h('div', { class: 'row', style: 'margin:0.8rem 0;' }, [
        h('button', { class: 'btn primary', 'data-testid': 'scene-open-subsystem', text: '新建子系统并打开', onclick: () => {
          const r = k.systemCreate('场景演示', root.NSVM.obj([['w', 900], ['h', 560]]));
          if (!r.ok) { wm.notify('创建失败', r.err); return; }
          wm.openSystemWindow(r.id, '场景演示（' + r.id + '）');
          wm.notify('子系统已创建', '请在其文件管理器中打开 ' + (opts.path || '场景文件'));
        } }),
        h('button', { class: 'btn', 'data-testid': 'scene-view-source', text: '查看资源内容', onclick: () => wm.openApp('editor', { path: opts.path }) })
      ]));
      const text = k.read(opts.path || '');
      if (text) body.appendChild(h('pre', { style: 'background:#100d19;padding:0.6rem;border-radius:0.4rem;max-height:16rem;overflow:auto;font-size:0.8rem;white-space:pre-wrap;', text: text.slice(0, 4000) }));
      return win;
    }
  }

  root.HelpApp = HelpApp;
  root.PlayerHostApp = PlayerHostApp;
})(typeof window !== 'undefined' ? window : globalThis);
