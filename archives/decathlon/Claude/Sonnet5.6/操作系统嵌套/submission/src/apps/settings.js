// 设置：系统名称、壁纸、强调色、界面缩放，实际影响根桌面并保存。
import { h, button } from '../desktop/dom.js';
import { WALLPAPERS, ACCENTS } from '../desktop/wallpapers.js';

const SCALES = [0.9, 1, 1.15, 1.25, 1.5];

export default {
  id: 'settings', name: '设置', icon: 'settings', desc: '名称、壁纸、强调色与缩放', width: 600, height: 520, minW: 420, minH: 340,
  single: true,
  mount(ctx) {
    const { os } = ctx;
    const s = () => os.settings;
    const name = h('input', { class: 'field', 'data-testid': 'settings-name', 'aria-label': '系统名称', maxlength: '20' });
    const applyName = () => {
      const v = name.value.trim();
      if (!v) { name.value = s().name; return; }
      s().name = v;
      os.saveSettings();
    };
    name.addEventListener('change', applyName);
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyName(); });

    const walls = h('div', { class: 'wall-grid', 'data-testid': 'settings-wallpaper', role: 'radiogroup', 'aria-label': '壁纸' },
      Object.entries(WALLPAPERS).map(([id, w]) => h('button', {
        type: 'button', class: 'wall-opt', 'data-value': id, role: 'radio', title: w.name,
        onclick: () => { s().wallpaper = id; os.saveSettings(); render(); },
      }, h('i', { style: { backgroundImage: 'url("' + w.url + '")' } }), h('span', { text: w.name }))));

    const accents = h('div', { class: 'accent-row', 'data-testid': 'settings-accent', role: 'radiogroup', 'aria-label': '强调色' },
      ACCENTS.map((a) => h('button', {
        type: 'button', class: 'accent-opt', 'data-value': a.value, role: 'radio', title: a.name, 'aria-label': a.name, style: { background: a.value },
        onclick: () => { s().accent = a.value; os.saveSettings(); render(); },
      })));

    const scale = h('div', { class: 'seg', 'data-testid': 'settings-scale', role: 'radiogroup', 'aria-label': '界面缩放' },
      SCALES.map((v) => h('button', {
        type: 'button', 'data-value': String(v), role: 'radio', text: Math.round(v * 100) + '%',
        onclick: () => { s().scale = v; os.saveSettings(); render(); },
      })));

    function render() {
      if (document.activeElement !== name) name.value = s().name;
      for (const [grp, val] of [[walls, s().wallpaper], [accents, s().accent], [scale, String(s().scale)]]) {
        for (const b of grp.children) {
          const on = b.getAttribute('data-value') === val;
          b.classList.toggle('selected', on);
          b.setAttribute('aria-checked', on ? 'true' : 'false');
        }
      }
    }

    ctx.body.append(h('div', { class: 'settings scroll' },
      h('section', {}, h('h4', { text: '系统名称' }), h('div', { class: 'row' }, name, button('应用', { primary: true, testid: 'settings-name-apply', onclick: applyName }))),
      h('section', {}, h('h4', { text: '壁纸' }), walls),
      h('section', {}, h('h4', { text: '强调色' }), accents),
      h('section', {}, h('h4', { text: '界面缩放' }), scale, h('p', { class: 'hint', text: '缩放同时作用于根桌面和其中的子系统画面，鼠标命中位置随之换算。' })),
      h('section', {}, h('h4', { text: '资源与预算' }), h('p', { class: 'hint', text: '总预算、内存与存储配额在任务管理器中调整。' }),
        button('打开任务管理器', { icon: 'tasks', onclick: () => os.wm.launch('tasks') }))));
    ctx.on('settings', render);
    render();
    return { focus: () => {} };
  },
};
