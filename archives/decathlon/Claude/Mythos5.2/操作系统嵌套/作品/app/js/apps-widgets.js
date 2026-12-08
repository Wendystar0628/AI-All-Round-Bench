/* 小组件：时钟与日历、倒计时与秒表、便笺、剪贴板历史、通知中心、快捷设置。状态属于根系统。*/
(function (G) {
'use strict';
const { h, ico, btn, pad2 } = G.NOSDom;
function fmtMs(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60); }
function fmtSw(ms) { const t = Math.floor(ms / 10); return pad2(Math.floor(t / 6000)) + ':' + pad2(Math.floor(t / 100) % 60) + '.' + pad2(t % 100); }

G.NOSApps = G.NOSApps || { classes: {} };
G.NOSApps.extraInit = G.NOSApps.extraInit || [];
G.NOSApps.extraInit.push((ctx) => { // 倒计时与秒表属于根系统服务：窗口关闭后仍在运行，到时产生通知
  const S = ctx.svc = { timer: { total: 0, endAt: 0, left: 0, state: 'idle' }, sw: { start: 0, acc: 0, run: false, laps: [] }, cal: { y: new Date().getFullYear(), m: new Date().getMonth() } };
  ctx.frameHooks.push(() => {
    const t = S.timer; if (t.state === 'running') { t.left = t.endAt - ctx.root.clock; if (t.left <= 0) { t.left = 0; t.state = 'done'; ctx.desk.notify('倒计时结束', '设定的 ' + fmtMs(t.total) + ' 已到', 'ok'); ctx.root.emit('widget'); } }
  });
});

class WidgetsApp {
  constructor(desk, win) { this.desk = desk; this.win = win; this.root = desk.root; this.ctx = G.NOS; this.S = this.ctx.svc; }
  mount(body) {
    body.classList.add('scroll'); this.body = body; this.grid = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px;padding:10px', tid: 'widgets-panel', aria: '小组件面板', 'd-system-id': 'outer' }); body.appendChild(this.grid);
    this.build(); this.timer = setInterval(() => this.tick(), 200); this.cl = () => this.renderClip(); this.root.on('clip', this.cl); this.nl = () => this.renderNotif(); this.root.on('notify', this.nl);
  }
  destroy() { clearInterval(this.timer); for (const [k, f] of [['clip', this.cl], ['notify', this.nl]]) { const l = this.root.listeners[k]; if (l) { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); } } }
  card(title, icon, ...c) { return h('div', { class: 'card' }, h('div', { class: 'row gap', style: 'font-weight:700;margin-bottom:8px;color:var(--acc-d)' }, ico(icon, 16), title), ...c); }
  now() { return new Date(this.root.wallBase + this.root.clock); }
  build() {
    const S = this.S; this.grid.textContent = '';
    this.clockEl = h('div', { style: 'font-size:34px;font-weight:700;font-family:var(--mono);text-align:center', tid: 'widget-clock', aria: '时钟' }); this.dateEl = h('div', { class: 'dim', style: 'text-align:center' });
    this.grid.appendChild(this.card('时钟', 'clock', this.clockEl, this.dateEl));
    this.calEl = h('div', { tid: 'widget-calendar', aria: '日历' }); this.grid.appendChild(this.card('日历', 'calendar', this.calEl)); this.renderCal();
    this.tIn = h('input', { class: 'in mono', style: 'width:84px', value: S.timer.total ? String(Math.round(S.timer.total / 1000)) : '30', tid: 'widget-timer-input', aria: '倒计时秒数', title: '秒数（也可输入 mm:ss）', onkeydown: (e) => e.stopPropagation() }); this.tOut = h('div', { style: 'font-size:28px;font-weight:700;font-family:var(--mono);margin:6px 0', tid: 'widget-timer-display', aria: '倒计时读数' });
    this.grid.appendChild(this.card('倒计时', 'timer', h('div', { class: 'row gap' }, this.tIn, h('span', { class: 'dim', text: '秒' })), this.tOut, h('div', { class: 'row gap' }, btn('开始', () => this.timerStart(), { cls: 'p', tid: 'widget-timer-start' }), btn('暂停', () => this.timerPause(), { tid: 'widget-timer-pause' }), btn('重置', () => this.timerReset(), { tid: 'widget-timer-reset' }))));
    this.swOut = h('div', { style: 'font-size:28px;font-weight:700;font-family:var(--mono);margin:6px 0', tid: 'widget-sw-display' }); this.lapEl = h('div', { class: 'dim mono', style: 'max-height:60px;overflow:auto;font-size:12px' });
    this.grid.appendChild(this.card('秒表', 'timer', this.swOut, h('div', { class: 'row gap' }, btn('开始/停止', () => { const w = S.sw; if (w.run) { w.acc += this.root.clock - w.start; w.run = false; } else { w.start = this.root.clock; w.run = true; } }, { cls: 'p', tid: 'widget-sw-toggle' }), btn('计次', () => { const w = S.sw; w.laps.unshift(fmtSw(w.acc + (w.run ? this.root.clock - w.start : 0))); }, { tid: 'widget-sw-lap' }), btn('清零', () => { S.sw = { start: 0, acc: 0, run: false, laps: [] }; this.S.sw = S.sw; }, { tid: 'widget-sw-reset' })), this.lapEl));
    const saved = this.root.disk.get('/Documents/便笺.txt') || ''; this.note = h('textarea', { class: 'in', style: 'width:100%;height:96px;padding:6px;resize:none;user-select:text', tid: 'widget-note-text', aria: '便笺', value: saved, placeholder: '在这里写点什么…', onkeydown: (e) => e.stopPropagation(), oninput: () => { this.noteSt.textContent = '● 未保存'; } }); this.noteSt = h('span', { class: 'dim', text: saved ? '已保存' : '' });
    this.grid.appendChild(this.card('便笺', 'note', this.note, h('div', { class: 'row gap', style: 'margin-top:6px' }, btn('保存', () => { this.root.disk.put('/Documents/便笺.txt', this.note.value, Date.now()); this.root.fsChanged(); this.noteSt.textContent = '已保存到 /Documents/便笺.txt'; this.desk.notify('便笺已保存', '/Documents/便笺.txt', 'ok', true); }, { cls: 'p', tid: 'widget-note-save' }), this.noteSt)));
    this.clipEl = h('div', { tid: 'widget-clipboard-list', aria: '剪贴板历史', style: 'max-height:150px;overflow:auto' }); this.grid.appendChild(this.card('剪贴板历史', 'clipboard', this.clipEl, h('div', { style: 'margin-top:6px' }, btn('清空', () => { G.NOSClip = []; this.renderClip(); }, { tid: 'widget-clipboard-clear' })))); this.renderClip();
    this.notifEl = h('div', { tid: 'widget-notifications', aria: '通知中心', style: 'max-height:150px;overflow:auto' }); this.dndBtn = h('button', { class: 'btn', tid: 'widget-dnd', aria: '免打扰', onclick: () => { this.desk.settings.dnd = !this.desk.settings.dnd; this.desk.applySettings(); this.renderNotif(); } });
    this.grid.appendChild(this.card('通知中心', 'bell', this.notifEl, h('div', { class: 'row gap', style: 'margin-top:6px' }, this.dndBtn, btn('清空', () => { this.desk.notifs = []; this.desk.updateBadge(); this.renderNotif(); }, { tid: 'widget-notif-clear' })))); this.renderNotif();
    const qs = h('div', { class: 'row gap', style: 'flex-wrap:wrap' }); for (const [k, l] of [['blue', '蓝'], ['teal', '青'], ['amber', '琥珀'], ['rose', '玫红'], ['violet', '紫']]) qs.appendChild(h('button', { class: 'btn', tid: 'widget-quick-accent', 'd-value': k, aria: '强调色 ' + l, onclick: () => { this.desk.settings.accent = k; this.desk.applySettings(); } }, l));
    this.grid.appendChild(this.card('快捷设置', 'gear', h('div', { class: 'dim', text: '强调色（与设置应用同一份状态）' }), qs, h('div', { class: 'row gap', style: 'margin-top:8px' }, [90, 100, 125, 150].map((v) => h('button', { class: 'btn', tid: 'widget-quick-scale', 'd-value': v, aria: '缩放 ' + v, onclick: () => { this.desk.settings.scale = v; this.desk.applySettings(); } }, v + '%')))));
    this.tick();
  }
  renderCal() {
    const c = this.S.cal; const first = new Date(c.y, c.m, 1); const days = new Date(c.y, c.m + 1, 0).getDate(); const today = this.now(); const t = h('table', { style: 'width:100%;text-align:center;border-collapse:collapse' });
    t.appendChild(h('tr', null, ['日', '一', '二', '三', '四', '五', '六'].map((x) => h('th', { class: 'dim', style: 'font-size:11px;padding:2px', text: x })))); let row = h('tr'); for (let i = 0; i < first.getDay(); i++) row.appendChild(h('td')); for (let d = 1; d <= days; d++) { const isT = today.getFullYear() === c.y && today.getMonth() === c.m && today.getDate() === d; row.appendChild(h('td', { style: 'padding:3px;border-radius:6px;' + (isT ? 'background:var(--acc);color:#fff;font-weight:700' : ''), text: d })); if ((first.getDay() + d) % 7 === 0) { t.appendChild(row); row = h('tr'); } } if (row.children.length) t.appendChild(row);
    this.calEl.textContent = ''; this.calEl.append(h('div', { class: 'row gap', style: 'justify-content:space-between;margin-bottom:6px' }, btn('', () => { c.m--; if (c.m < 0) { c.m = 11; c.y--; } this.renderCal(); }, { icon: 'back', cls: 'icon', tid: 'widget-cal-prev', aria: '上个月' }), h('b', { tid: 'widget-cal-title', text: c.y + ' 年 ' + (c.m + 1) + ' 月' }), btn('', () => { c.m++; if (c.m > 11) { c.m = 0; c.y++; } this.renderCal(); }, { icon: 'fwd', cls: 'icon', tid: 'widget-cal-next', aria: '下个月' })), t);
  }
  parseSecs(v) { v = v.trim(); if (v.includes(':')) { const p = v.split(':').map(Number); return (p[0] * 60 + (p[1] || 0)); } return Number(v); }
  timerStart() { const t = this.S.timer; if (t.state === 'paused') { t.endAt = this.root.clock + t.left; t.state = 'running'; return; } const s = this.parseSecs(this.tIn.value); if (!(s > 0)) { this.desk.notify('倒计时', '请输入大于 0 的秒数', 'err'); return; } t.total = s * 1000; t.endAt = this.root.clock + t.total; t.left = t.total; t.state = 'running'; this.desk.notify('倒计时已开始', s + ' 秒后提醒', 'info', true); }
  timerPause() { const t = this.S.timer; if (t.state === 'running') { t.left = t.endAt - this.root.clock; t.state = 'paused'; } }
  timerReset() { const t = this.S.timer; t.state = 'idle'; t.left = 0; }
  tick() {
    const d = this.now(); this.clockEl.textContent = pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); this.dateEl.textContent = d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 星期' + '日一二三四五六'[d.getDay()];
    const t = this.S.timer; const left = t.state === 'running' ? Math.max(0, t.endAt - this.root.clock) : t.left; this.tOut.textContent = t.state === 'idle' ? '--:--' : fmtMs(left); this.tOut.style.color = t.state === 'done' ? '#15803d' : ''; this.tOut.setAttribute('data-state', t.state); this.tOut.setAttribute('data-remaining-ms', Math.round(left));
    const w = this.S.sw; this.swOut.textContent = fmtSw(w.acc + (w.run ? this.root.clock - w.start : 0)); this.lapEl.textContent = w.laps.slice(0, 20).map((x, i) => (w.laps.length - i) + '. ' + x).join('\n'); this.lapEl.style.whiteSpace = 'pre';
  }
  renderClip() { const l = G.NOSClip || []; this.clipEl.textContent = ''; if (!l.length) this.clipEl.appendChild(h('div', { class: 'dim', text: '还没有复制过内容（电子表格选区与文本的复制会记录在这里）' })); for (const x of l.slice(0, 20)) this.clipEl.appendChild(h('div', { class: 'ci', tid: 'widget-clipboard-item', style: 'padding:4px 6px;border-bottom:1px solid #edf0f7;cursor:pointer', title: '点击再次复制', onclick: () => { try { navigator.clipboard.writeText(x.text); } catch (e) { } this.desk.notify('已复制', x.text.slice(0, 30), 'ok', true); } }, h('div', { style: 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis', text: x.text.replace(/\n/g, ' ⏎ ') }), h('div', { class: 'dim', style: 'font-size:11px', text: x.src + ' · ' + new Date(x.t).toLocaleTimeString() }))); }
  renderNotif() { const l = this.desk.notifs; this.notifEl.textContent = ''; this.dndBtn.textContent = ''; this.dndBtn.append(ico('bell', 14), this.desk.settings.dnd ? '免打扰：开' : '免打扰：关'); this.dndBtn.classList.toggle('on', this.desk.settings.dnd); if (!l.length) this.notifEl.appendChild(h('div', { class: 'dim', text: '暂无通知' })); for (const n of l.slice(0, 20)) this.notifEl.appendChild(h('div', { style: 'padding:4px 6px;border-bottom:1px solid #edf0f7', tid: 'widget-notification-item' }, h('b', { text: n.title }), h('div', { class: 'dim', style: 'font-size:12px', text: n.text }))); }
}
G.NOSApps.classes.widgets = WidgetsApp;
})(window);
