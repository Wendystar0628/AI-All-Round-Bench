/* 根系统设置：系统名称、壁纸、强调色与界面缩放；设置实际影响桌面并能保留。 */
(function (root) {
  'use strict';
  const UI = root.UI;
  const h = UI.h;

  const ACCENTS = ['#7a3ff2', '#12a594', '#e08a2b', '#e05263', '#2c7be5', '#8b5cf6'];
  const SCALES = [0.85, 1, 1.15, 1.3];

  class SettingsApp {
    static open(wm, opts) {
      const k = wm.k;
      const body = h('div', { class: 'settings' });
      const win = wm.createWindow({ app: 'settings', title: '设置', icon: 'settings', w: 640, h: 520, minW: 420, minH: 320 });
      win.content.appendChild(body);
      const native = { path: '/apps/settings', mem: () => 0, slice: () => 0, suspend() { }, resume() { }, onEnd() { } };
      win.native = native;
      k.addNative('settings', native, 'app');

      function save() { k.write('/Config/settings.json', JSON.stringify(wm.settings)); }
      function render() {
        body.textContent = '';
        const g1 = h('div', { class: 'set-group' }, [h('h4', { text: '系统' })]);
        const nameIn = h('input', { class: 'input', 'data-testid': 'settings-name', value: wm.settings.name });
        nameIn.addEventListener('mousedown', (e) => e.stopPropagation());
        nameIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { wm.settings.name = nameIn.value.trim() || 'outer'; wm.applySettings(); save(); } });
        g1.appendChild(h('div', { class: 'set-row' }, [h('label', { text: '系统名称' }), nameIn,
          h('button', { class: 'btn', 'data-testid': 'settings-name-apply', text: '应用', onclick: () => { wm.settings.name = nameIn.value.trim() || 'outer'; wm.applySettings(); save(); } })]));
        body.appendChild(g1);

        const g2 = h('div', { class: 'set-group' }, [h('h4', { text: '壁纸' })]);
        const wl = h('div', { class: 'row', style: 'flex-wrap:wrap;', 'data-testid': 'settings-wallpaper' });
        for (const w of (root.WALLPAPERS || [])) {
          const el = h('div', {
            class: 'wall-opt' + (wm.settings.wallpaper === w.id ? ' sel' : ''),
            'data-testid': 'settings-wallpaper', 'data-value': w.id, title: w.label,
            style: 'background-image:url(' + w.url + ');'
          });
          el.addEventListener('click', () => { wm.settings.wallpaper = w.id; wm.applySettings(); save(); render(); });
          wl.appendChild(el);
        }
        g2.appendChild(wl);
        body.appendChild(g2);

        const g3 = h('div', { class: 'set-group' }, [h('h4', { text: '强调色' })]);
        const al = h('div', { class: 'row', 'data-testid': 'settings-accent' });
        for (const c of ACCENTS) {
          const el = h('div', { class: 'accent-opt' + (wm.settings.accent === c ? ' sel' : ''), 'data-testid': 'settings-accent', 'data-value': c, style: 'background:' + c + ';', title: c });
          el.addEventListener('click', () => { wm.settings.accent = c; wm.applySettings(); save(); render(); });
          al.appendChild(el);
        }
        g3.appendChild(al);
        body.appendChild(g3);

        const g4 = h('div', { class: 'set-group' }, [h('h4', { text: '界面缩放' })]);
        const sl = h('div', { class: 'row', 'data-testid': 'settings-scale' });
        for (const s of SCALES) {
          const el = h('button', { class: 'btn' + (Math.abs(wm.settings.scale - s) < 0.01 ? ' primary' : ''), 'data-testid': 'settings-scale', 'data-value': String(s), text: Math.round(s * 100) + '%' });
          el.addEventListener('click', () => { wm.settings.scale = s; wm.applySettings(); save(); render(); });
          sl.appendChild(el);
        }
        g4.appendChild(sl);
        g4.appendChild(h('div', { class: 'muted', style: 'margin-top:0.5rem;font-size:0.82rem;', text: '缩放后所有窗口、控件与输入命中都会按新比例重新布局。' }));
        body.appendChild(g4);

        const g5 = h('div', { class: 'set-group' }, [h('h4', { text: '关于与说明' })]);
        g5.appendChild(h('div', { class: 'row' }, [
          h('button', { class: 'btn', 'data-testid': 'settings-help', text: '打开操作说明', onclick: () => wm.openApp('help') })
        ]));
        body.appendChild(g5);
      }
      render();
      return win;
    }
  }

  root.SettingsApp = SettingsApp;
  root.SETTING_ACCENTS = ACCENTS;
})(typeof window !== 'undefined' ? window : globalThis);
