/* 界面通用控件：图标、数值/颜色/下拉输入、上下文菜单、对话框、提示 */
(function () {
  'use strict';
  const AE = window.AE, U = AE.U, M = AE.Model;
  const UI = (AE.UI = {});
  const el = U.el;
  UI.el = el;

  const ICONS = {
    select: 'M3 2l9 5-4 1.2L6.5 13z', hand: 'M5 8V3.5a1 1 0 0 1 2 0V7m0-.5V2.5a1 1 0 0 1 2 0V7m0-.8V3.5a1 1 0 0 1 2 0V8m0-1.5a1 1 0 0 1 2 0V10c0 3-2 4.5-4.5 4.5S4 13 3.5 11L2.5 9.2a1 1 0 0 1 1.7-1z',
    anchor: 'M8 2v12M4 5h8M3 9c0 3 2 5 5 5s5-2 5-5', rotate: 'M13 8a5 5 0 1 1-2-4M11 1v3h-3', scale: 'M2 14V2h12M2 14l9-9M8 5h3v3',
    rect: 'M2.5 4.5h11v7h-11z', ellipse: 'M8 3.5c3 0 5.5 2 5.5 4.5S11 12.5 8 12.5 2.5 10.5 2.5 8 5 3.5 8 3.5z',
    pen: 'M2.5 13.5l1.2-4.2L11 2l3 3-7.3 7.3zM9.5 3.5l3 3', text: 'M3 4V2.5h10V4M8 2.5v11M5.5 13.5h5', pin: 'M8 1.5a3 3 0 0 1 3 3c0 2-3 4-3 4s-3-2-3-4a3 3 0 0 1 3-3zM8 8.5v6',
    eye: 'M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8zM8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', eyeOff: 'M2 2l12 12M1.5 8S4 3.5 8 3.5c1.2 0 2.2.4 3.1 1M14.5 8s-1.4 2.4-3.7 3.6',
    lock: 'M4 7V5a4 4 0 0 1 8 0v2M3.5 7h9v6.5h-9z', unlock: 'M4 7V5a4 4 0 0 1 7.5-2M3.5 7h9v6.5h-9z',
    play: 'M4 2.5l9 5.5-9 5.5z', pause: 'M4.5 3v10M11.5 3v10', prev: 'M11.5 3l-6 5 6 5zM4 3v10', next: 'M4.5 3l6 5-6 5zM12 3v10', loop: 'M3 8a5 5 0 0 1 9-3M13 2v3.5H9.5M13 8a5 5 0 0 1-9 3M3 14v-3.5h3.5',
    diamond: 'M8 2.5l5.5 5.5L8 13.5 2.5 8z', fx: 'M5 13c1.5 0 2-1 2.6-3l1-3.4c.5-1.6 1.2-2.6 2.9-2.6M4 7.5h6', plus: 'M8 3v10M3 8h10', trash: 'M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5', copy: 'M5 5h8v9H5zM3 11V2h8',
    fit: 'M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4', grid: 'M2 5.5h12M2 10.5h12M5.5 2v12M10.5 2v12', snap: 'M8 2v4M8 10v4M2 8h4M10 8h4', sound: 'M2 6h3l4-3v10l-4-3H2zM11.5 5.5a3.5 3.5 0 0 1 0 5M13 3.5a6 6 0 0 1 0 9',
    node: 'M2 3h4v3H2zM10 10h4v3h-4zM6 4.5h2.5v7H10', curve: 'M2 13C6 13 6 3 14 3', layers: 'M8 2l6 3-6 3-6-3zM2 8l6 3 6-3M2 11l6 3 6-3', camera: 'M2 5h8v6H2zM10 7l4-2v6l-4-2z', light: 'M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6L13 13M3 13l1.4-1.4M11.6 4.4L13 3',
    cube: 'M8 1.5l5.5 3v7L8 14.5l-5.5-3v-7zM2.5 4.5L8 7.5l5.5-3M8 7.5v7', particle: 'M8 8m-1 0a1 1 0 1 0 2 0 1 1 0 1 0-2 0M3 4l1 1M13 4l-1 1M3 12l1-1M13 12l-1-1M8 2v1.5M8 12.5V14', wave: 'M1.5 8c1.5-5 3-5 4.5 0s3 5 4.5 0 3-5 4-2', null: 'M3 3l10 10M13 3L3 13', adjust: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zM8 2v12', precomp: 'M2 3h12v10H2zM2 6h12M6 6v7', shape: 'M8 2l6 6-6 6-6-6z', max: 'M2 2h12v12H2zM5 5h6v6H5z', edit: 'M2 14l1-4L11 2l3 3-8 8z', up: 'M8 13V3M4 7l4-4 4 4', down: 'M8 3v10M4 9l4 4 4-4', group: 'M2 2h5v5H2zM9 9h5v5H9zM7 4.5h2v4.5', magnet: 'M4 2v6a4 4 0 0 0 8 0V2h-3v6a1 1 0 0 1-2 0V2z',
  };
  const FILLED = { play: 1, pause: 1, diamond: 1, select: 1 };
  UI.icon = (name, size) => {
    const d = ICONS[name] || ICONS.diamond;
    return U.svg('svg', { viewBox: '0 0 16 16', width: size || 14, height: size || 14, style: 'flex:none;' + (FILLED[name] ? 'fill:currentColor;' : 'fill:none;') + 'stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round' }, [U.svg('path', { d })]);
  };
  UI.ICON_NAMES = Object.keys(ICONS);

  // 数值输入：拖动微调、单击编辑、上下键步进、回车确认
  UI.num = (o) => {
    const inp = el('input', { class: 'nf' + (o.wide ? ' wide' : ''), spellcheck: 'false', title: o.title || '' });
    let v = o.value;
    const fmt = () => { inp.value = typeof v === 'number' ? U.fmt(v, o.digits === undefined ? 2 : o.digits) : String(v); };
    fmt();
    const clampV = (x) => { if (o.min !== undefined) x = Math.max(o.min, x); if (o.max !== undefined) x = Math.min(o.max, x); return x; };
    const apply = (x) => { v = clampV(x); fmt(); if (o.onInput) o.onInput(v); };
    const begin = () => { if (o.onBegin) o.onBegin(); };
    const end = () => { if (o.onEnd) o.onEnd(); };
    inp.addEventListener('pointerdown', (e) => {
      if (document.activeElement === inp || o.disabled) return;
      e.preventDefault();
      const sx = e.clientX, sv = typeof v === 'number' ? v : 0;
      let moved = false;
      const mv = (ev) => {
        const dx = ev.clientX - sx;
        if (!moved && Math.abs(dx) < 3) return;
        if (!moved) { moved = true; begin(); }
        const st = (o.step || 1) * (ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1);
        apply(sv + Math.round(dx / 2) * st);
      };
      const up = () => {
        window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
        if (moved) end(); else { inp.focus(); inp.select(); }
      };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    });
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { const x = parseFloat(inp.value); if (isFinite(x)) { begin(); apply(x); end(); } inp.blur(); }
      else if (e.key === 'Escape') { fmt(); inp.blur(); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const st = (o.step || 1) * (e.shiftKey ? 10 : 1); begin(); apply((typeof v === 'number' ? v : 0) + (e.key === 'ArrowUp' ? st : -st)); end(); }
    });
    inp.addEventListener('blur', () => { const x = parseFloat(inp.value); if (isFinite(x) && x !== v) { begin(); apply(x); end(); } else fmt(); });
    inp.addEventListener('focus', () => inp.select());
    if (o.disabled) inp.disabled = true;
    inp.setValue = (x) => { if (document.activeElement !== inp) { v = x; fmt(); } };
    return inp;
  };
  // 颜色：色块 + 不透明度
  UI.color = (o) => {
    const wrap = el('span', { style: { display: 'inline-flex', gap: '3px', alignItems: 'center' } });
    const sw = el('input', { type: 'color', class: 'swatch' });
    sw.value = U.color.hex(o.value);
    const al = UI.num({ value: Math.round((o.value[3] === undefined ? 1 : o.value[3]) * 100), step: 1, digits: 0, min: 0, max: 100, onBegin: o.onBegin, onEnd: o.onEnd, onInput: (x) => { const c = U.color.parseHex(sw.value); c[3] = x / 100; o.onInput(c); } });
    al.style.width = '44px';
    sw.addEventListener('input', () => { const c = U.color.parseHex(sw.value); c[3] = al.value / 100; if (o.onBegin) o.onBegin(); o.onInput(c); });
    sw.addEventListener('change', () => { if (o.onEnd) o.onEnd(); });
    wrap.append(sw, al);
    wrap.setValue = (c) => { if (document.activeElement !== sw) sw.value = U.color.hex(c); al.setValue(Math.round((c[3] === undefined ? 1 : c[3]) * 100)); };
    return wrap;
  };
  UI.select = (o) => {
    const s = el('select', { class: 'sel' + (o.cls ? ' ' + o.cls : '') });
    for (const it of o.options) { const [v, label] = Array.isArray(it) ? it : [it, it]; s.appendChild(el('option', { value: v, text: label })); }
    s.value = o.value;
    s.addEventListener('change', () => o.onChange(s.value));
    s.addEventListener('keydown', (e) => e.stopPropagation());
    s.setValue = (v) => { if (document.activeElement !== s) s.value = v; };
    return s;
  };
  UI.check = (label, checked, onChange) => {
    const inp = el('input', { type: 'checkbox' });
    inp.checked = !!checked;
    inp.addEventListener('change', () => onChange(inp.checked));
    return el('label', { class: 'chk' }, [inp, label]);
  };

  // 上下文菜单：items = [{label, kbd, run, disabled, sep, head}]
  let openMenu = null;
  UI.closeMenu = () => { if (openMenu) { openMenu.remove(); openMenu = null; } if (UI.onMenuClose) UI.onMenuClose(); };
  UI.menu = (items, x, y, cls) => {
    UI.closeMenu();
    const m = el('div', { class: cls || 'ctx' });
    for (const it of items) {
      if (it.sep) { m.appendChild(el('div', { class: 'mi-sep' })); continue; }
      if (it.head) { m.appendChild(el('div', { class: 'mi-head', text: it.head })); continue; }
      const row = el('div', { class: 'mi' + (it.disabled ? ' disabled' : ''), style: it.color ? { color: it.color } : null }, [el('span', { text: it.label }), it.kbd ? el('kbd', { text: it.kbd }) : null]);
      row.addEventListener('click', (e) => { e.stopPropagation(); UI.closeMenu(); if (!it.disabled && it.run) it.run(); });
      m.appendChild(row);
    }
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(2, Math.min(x, innerWidth - r.width - 4)) + 'px';
    m.style.top = Math.max(2, Math.min(y, innerHeight - r.height - 4)) + 'px';
    openMenu = m;
    return m;
  };
  window.addEventListener('pointerdown', (e) => { if (openMenu && !openMenu.contains(e.target) && !e.target.closest('.menu > button')) UI.closeMenu(); }, true);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') UI.closeMenu(); });

  // 对话框：{title, body, buttons:[{label, primary, run(close)}], width}
  UI.dialog = (o) => {
    const root = document.getElementById('modal-root');
    const close = () => { back.remove(); if (o.onClose) o.onClose(); };
    const foot = el('div', { class: 'mf' });
    for (const b of o.buttons || [{ label: '关闭', run: () => {} }]) foot.appendChild(el('button', { class: 'btn' + (b.primary ? ' primary' : ''), text: b.label, onclick: () => { if (b.run) { if (b.run(close) === false) return; } close(); } }));
    const box = el('div', { class: 'modal', style: o.width ? { minWidth: o.width + 'px' } : null }, [el('h3', { text: o.title }), el('div', { class: 'mb' }, o.body), foot]);
    const back = el('div', { class: 'modal-back' }, box);
    back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });
    root.appendChild(back);
    const first = box.querySelector('input,select,textarea,button.primary');
    if (first) first.focus();
    return close;
  };
  UI.confirm = (title, text, onYes) => UI.dialog({ title, body: el('p', { text }), buttons: [{ label: '取消', run: () => {} }, { label: '确定', primary: true, run: () => onYes() }] });
  UI.prompt = (title, label, value, onOk) => {
    const inp = el('input', { class: 'txt', value: value || '' });
    const close = UI.dialog({ title, body: el('div', { class: 'row' }, [el('span', { class: 'lbl', text: label }), inp]), buttons: [{ label: '取消', run: () => {} }, { label: '确定', primary: true, run: (c) => { onOk(inp.value); } }] });
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { onOk(inp.value); close(); } });
    inp.select();
  };

  let toastTimer = 0;
  UI.toast = (msg) => {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
  };

  // 属性行的标签名
  const LABELS = {
    'transform.anchor': '锚点', 'transform.position': '位置', 'transform.scale': '缩放', 'transform.rotation': '旋转', 'transform.rotX': 'X 旋转', 'transform.rotY': 'Y 旋转', 'transform.opacity': '不透明度',
    'geo.extrude.depth': '挤出深度', 'geo.extrude.bevel': '倒角', 'geo.material.color': '基础色', 'geo.material.metallic': '金属度', 'geo.material.roughness': '粗糙度', 'geo.material.emissive': '发光色', 'geo.material.emissiveIntensity': '发光强度', 'geo.material.opacity': '不透明度', 'geo.material.detail': '表面细节',
    'geo.subdivide': '细分边长', 'geo.tubeRadius': '曲线半径', 'camera.fov': '视角', 'camera.focus': '对焦距离', 'camera.aperture': '光圈', 'camera.poi': '目标点',
    'light.color': '颜色', 'light.intensity': '强度', 'light.falloff': '衰减范围', 'light.poi': '目标点', 'light.shadowSoft': '阴影柔和',
    'text.fontSize': '字号', 'text.leading': '行距', 'text.tracking': '字距', 'text.fill': '填充色', 'text.fillOpacity': '填充不透明度', 'text.stroke.color': '描边色', 'text.stroke.width': '描边宽度', 'text.stroke.opacity': '描边不透明度',
    'sound.master': '主音量', 'precomp.timeRemap': '时间重映射',
  };
  const PARAM_LABELS = {
    radius: '半径', threshold: '阈值', intensity: '强度', color: '颜色', opacity: '不透明度', angle: '角度', distance: '距离', softness: '柔和度', hue: '色相', saturation: '饱和度', lightness: '亮度', black: '暗部', white: '亮部', amount: '数量', exposure: '曝光', offset: '偏移', gamma: '伽马', size: '大小', seed: '种子', shadows: '阴影', midtones: '中间调', highlights: '高光', value: '数值',
    start: '起点', end: '终点', stagger: '错开', copies: '副本数', position: '位置', rotation: '旋转', scale: '缩放', anchor: '锚点', width: '宽度', round: '圆角', center: '中心', fontSize: '字号',
    rate: '速率', lifetime: '寿命', lifeRandom: '寿命随机', speed: '初速度', speedRandom: '速度随机', spread: '扩散', direction: '方向', inherit: '继承速度', drag: '阻力', gravity: '重力', color2: '结束色', bounce: '弹性', friction: '摩擦', strength: '强度', secSpeed: '次级速度', secLife: '次级寿命',
    gain: '亮度', gain0: '音量', pan: '声像', pitch: '音高', attack: '起音', decay: '衰减', sustain: '保持', release: '释音', cutoff: '截止频率', fm: '调频量', fmRatio: '调频比', noise: '噪声', falloff: '衰减', noiseScale: '噪声缩放', noiseSpeed: '噪声速度',
  };
  UI.label = (path) => {
    if (LABELS[path]) return LABELS[path];
    const seg = path.split('.');
    const last = seg[seg.length - 1];
    if (/^\d+$/.test(last)) return '第 ' + (+last + 1) + ' 项';
    return PARAM_LABELS[last] || last;
  };
  UI.TYPE_ICON = { shape: 'shape', text: 'text', null: 'null', adjust: 'adjust', precomp: 'precomp', camera: 'camera', light: 'light', geo: 'cube', particle: 'particle', sound: 'wave' };
  UI.typeIcon = (type, size) => UI.icon(UI.TYPE_ICON[type] || 'shape', size || 13);
  UI.isTyping = (e) => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
  UI.fps = () => A_comp().fps;
  const A_comp = () => M.activeComp();
})();
