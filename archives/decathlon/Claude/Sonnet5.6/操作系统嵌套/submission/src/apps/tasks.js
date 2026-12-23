// 任务管理器（根系统）：预算、内存与存储配额，进程与子系统的用量、剩余工作、挂起与结束。
import { h, button, fmtBytes, fmtNum, icon } from '../desktop/dom.js';

const STATE = {
  ready: '就绪', running: '运行中', sleep: '定时等待', recv: '等待消息', suspended: '已挂起', exited: '已结束', error: '出错',
  paused: '已暂停', stopped: '已停止', compiling: '编译中', wait: '等待子系统',
};
const KIND = { app: '应用', program: '程序', compiler: '编译器', system: '子系统', job: '后台工作' };

export default {
  id: 'tasks', name: '任务管理器', icon: 'tasks', desc: '进程、预算与资源配额', width: 900, height: 520, minW: 560, minH: 320,
  single: true,
  mount(ctx) {
    const { os } = ctx;
    const k = os.kernel;
    const cfg = k.config;

    const field = (testid, label, get, set, unit) => {
      const input = h('input', { class: 'field num', 'data-testid': testid, 'aria-label': label, inputmode: 'numeric' });
      const apply = () => {
        const v = Number(input.value);
        if (!Number.isFinite(v) || v < 0) { input.value = get(); return; }
        set(v);
        os.scheduleSave();
        input.value = get();
      };
      input.addEventListener('change', apply);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { apply(); input.blur(); } });
      input.value = get();
      const meter = h('div', { class: 'meter' }, h('i'));
      const text = h('span', { class: 'meter-text' });
      const el = h('div', { class: 'quota' }, h('label', { text: label }), h('div', { class: 'row' }, input, h('span', { class: 'unit', text: unit })), meter, text);
      return { el, input, meter, text, get };
    };
    const budget = field('tasks-budget', '每逻辑步总预算', () => cfg.budget, (v) => { cfg.budget = Math.round(v); }, '指令单位/步');
    const memory = field('tasks-memory', '内存总配额', () => Math.round(cfg.memory / 1048576), (v) => { cfg.memory = Math.max(16, Math.round(v)) * 1048576; }, 'MB');
    const storage = field('tasks-storage', '存储总配额', () => Math.round(cfg.storage / 1048576), (v) => { cfg.storage = Math.max(4, Math.round(v)) * 1048576; os.fs.disk.quota = cfg.storage; }, 'MB');

    const rows = h('div', { class: 'proc-rows' });
    const head = h('div', { class: 'proc-row proc-head' }, ['进程', '类型', '状态', '本步用量', '累计', '内存', '消息', '剩余工作', '每步配额', '操作'].map((t) => h('span', { text: t })));
    const views = h('div', { class: 'view-list' });
    const childBox = h('div', { class: 'child-list' });
    ctx.body.append(h('div', { class: 'tasks scroll' },
      h('div', { class: 'quota-grid' }, budget.el, memory.el, storage.el),
      h('h4', { text: '子系统资源分配' }), childBox,
      h('h4', { text: '进程' }), h('div', { class: 'proc-table' }, head, rows),
      h('h4', { text: '浏览器网页视图（由 Chromium 运行，不计入逻辑步预算）' }), views,
      h('p', { class: 'hint', text: '预算按指令计费：程序每条指令 1 单位；文件、复制、编译、采样、场景提交等按规模计费。一步内用不完的工作保留到下一步继续。' })));

    const rowEls = new Map();
    const childEls = new Map();

    function quotaInput(testid, attrs, value, apply) {
      const i = h('input', { class: 'field num small', 'data-testid': testid, inputmode: 'numeric', placeholder: '不限', 'aria-label': '每步配额', value: value || '' });
      for (const a in attrs) i.setAttribute(a, attrs[a]);
      i.addEventListener('change', () => apply(Math.max(0, Math.round(Number(i.value) || 0))));
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter') i.blur(); });
      return i;
    }

    function refresh() {
      const list = k.procRows();
      let used = 0, sysSelf = k.kernelWork || k.kernelLast, mem = 0;
      for (const p of list) { used += p.last; mem += p.mem; }
      budget.text.textContent = '上一步使用 ' + fmtNum(used) + '，根内核自身 ' + fmtNum(sysSelf) + '，剩余 ' + fmtNum(Math.max(0, cfg.budget - used));
      budget.meter.firstChild.style.width = Math.min(100, (used / Math.max(1, cfg.budget)) * 100) + '%';
      memory.text.textContent = '已用 ' + fmtBytes(mem) + ' / ' + fmtBytes(cfg.memory);
      memory.meter.firstChild.style.width = Math.min(100, (mem / cfg.memory) * 100) + '%';
      storage.text.textContent = '已用 ' + fmtBytes(os.fs.disk.used) + ' / ' + fmtBytes(os.fs.disk.quota);
      storage.meter.firstChild.style.width = Math.min(100, (os.fs.disk.used / os.fs.disk.quota) * 100) + '%';
      for (const f of [budget, memory, storage]) if (document.activeElement !== f.input) f.input.value = f.get();

      const seen = new Set();
      for (const p of list) {
        seen.add(p.pid);
        let row = rowEls.get(p.pid);
        if (!row) {
          const cells = Array.from({ length: 10 }, () => h('span'));
          row = { el: h('div', { class: 'proc-row', 'data-testid': 'tasks-row', 'data-pid': String(p.pid) }, cells), cells };
          cells[8].append(quotaInput('tasks-proc-quota', { 'data-pid': String(p.pid) }, p.quota, (v) => {
            const pr = k.procs.get(p.pid);
            if (!pr) return;
            if (pr.kind === 'system') k.childControl(pr.key, 'cap', v);
            else pr.quota = v;
          }));
          row.susp = button('挂起', { testid: 'tasks-suspend', onclick: () => { const pr = k.procs.get(p.pid); if (!pr) return; (pr.state === 'suspended' || pr.state === 'paused') ? k.resume(p.pid) : k.suspend(p.pid); refresh(); } });
          row.end = button('结束', { testid: 'tasks-end', danger: true, onclick: () => { k.kill(p.pid); refresh(); } });
          cells[9].append(row.susp, row.end);
          rowEls.set(p.pid, row);
          rows.append(row.el);
        }
        const c = row.cells;
        const stateText = (STATE[p.state] || p.state) + (p.progress != null ? '（' + p.progress + '）' : '');
        c[0].textContent = p.pid + ' · ' + (p.sysName || p.name);
        c[0].title = p.path || p.name;
        c[1].textContent = KIND[p.kind] || p.kind;
        c[2].textContent = stateText;
        c[2].className = 'st-' + p.state;
        c[2].title = p.error || '';
        c[3].textContent = fmtNum(p.last);
        c[4].textContent = fmtNum(p.total);
        c[5].textContent = fmtBytes(p.mem);
        c[6].textContent = p.msgs;
        c[7].textContent = p.pending ? fmtNum(p.pending) : '—';
        const susp = p.state === 'suspended' || p.state === 'paused';
        row.susp.lastChild.textContent = susp ? '恢复' : '挂起';
        row.susp.disabled = p.state === 'exited' || p.state === 'error' || p.state === 'stopped' || p.kind === 'app';
        row.el.setAttribute('data-state', p.state);
      }
      for (const [pid, row] of rowEls) if (!seen.has(pid)) { row.el.remove(); rowEls.delete(pid); }

      const kids = list.filter((p) => p.kind === 'system');
      const seenKids = new Set();
      for (const p of kids) {
        seenKids.add(p.key);
        let card = childEls.get(p.key);
        if (!card) {
          const info = h('div', { class: 'child-info' });
          const grant = quotaInput('tasks-grant', { 'data-target-system-id': p.sysName }, p.quota, (v) => k.childControl(p.key, 'cap', v));
          card = { el: h('div', { class: 'child-card', 'data-target-system-id': p.sysName }, h('b', {}, icon('systems', 14), ' ' + p.sysName), info, h('label', {}, '每步预算上限 ', grant)), info, grant };
          childEls.set(p.key, card);
          childBox.append(card.el);
        }
        if (document.activeElement !== card.grant) card.grant.value = p.quota || '';
        card.info.replaceChildren(
          h('span', { text: '状态 ' + (STATE[p.state] || p.state) }),
          h('span', { text: '本步 ' + fmtNum(p.last) }),
          h('span', { text: '内核自身 ' + fmtBytes(p.self) + ' · 内部程序 ' + fmtBytes(p.inner) }),
          h('span', { text: '内存 ' + fmtBytes(p.mem) }),
          h('span', { text: '存储 ' + fmtBytes(p.storage) }),
          h('span', { text: '剩余工作 ' + (p.pending ? fmtNum(p.pending) : '无') }));
      }
      for (const [key, card] of childEls) if (!seenKids.has(key)) { card.el.remove(); childEls.delete(key); }
      if (!kids.length) childBox.setAttribute('data-empty', '尚无子系统。开始菜单中可以新建。');
      else childBox.removeAttribute('data-empty');

      const tabs = os.browserViews ? os.browserViews() : [];
      const key = JSON.stringify(tabs);
      if (views._key !== key) {
        views._key = key;
        views.replaceChildren(...(tabs.length ? tabs.map((t) => h('div', { class: 'view-row' }, icon('browser', 14), h('span', { text: t.title || t.url }), h('em', { text: t.loadState }))) : [h('div', { class: 'hint', text: '没有打开的网页' })]));
      }
    }
    let n = 0;
    ctx.on('tick', () => { if (++n % 8 === 0 && ctx.win.state !== 'min') refresh(); });
    refresh();
    return {};
  },
};
