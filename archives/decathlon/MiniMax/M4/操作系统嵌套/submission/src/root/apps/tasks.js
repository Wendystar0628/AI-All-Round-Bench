/* 根系统任务管理器：应用、自定义进程、直属子系统承载进程及其父子关系；
 * 查看状态、实际工作量、剩余工作、内存占用与错误；执行挂起、继续、结束；
 * 调整本系统总预算、内存与存储配额、进程额度与子系统拨付上限。 */
(function (root) {
  'use strict';
  const UI = root.UI;
  const h = UI.h;
  const VM = root.NSVM;

  class TasksApp {
    static open(wm, opts) {
      const k = wm.k;
      const st = { sel: 0 };
      const native = { path: '/apps/tasks', mem: () => 0, slice: () => 0, suspend() { }, resume() { }, onEnd() { } };
      const bar = h('div', { class: 'toolbar' });
      const body = h('div', { class: 'tasks' });
      const tableWrap = h('div', { class: 'scroll', style: 'flex:1;' });
      const status = h('div', { class: 'statusbar' });
      body.appendChild(bar); body.appendChild(tableWrap); body.appendChild(status);
      const win = wm.createWindow({ app: 'tasks', title: '任务管理器', icon: 'tasks', w: 860, h: 540, native, minW: 520, minH: 320 });
      win.content.appendChild(body);
      native.pid = win.native.pid;

      const num = (v, w2) => h('input', { class: 'input', 'data-testid': v.tid, value: String(v.value), style: 'width:' + (w2 || 6) + 'rem;', 'data-target-system-id': v.target });
      const budgetIn = h('input', { class: 'input', 'data-testid': 'tasks-budget', value: String(k.budget), style: 'width:6.5rem;' });
      const memIn = h('input', { class: 'input', 'data-testid': 'tasks-memory', value: String(Math.round(k.memLimit / 1048576)), style: 'width:5rem;' });
      const stoIn = h('input', { class: 'input', 'data-testid': 'tasks-storage', value: String(Math.round(k.storageLimit / 1048576)), style: 'width:5rem;' });
      const rateIn = h('input', { class: 'input', 'data-testid': 'tasks-rate', value: String(k.rate), style: 'width:4rem;' });
      for (const el of [budgetIn, memIn, stoIn, rateIn]) { el.addEventListener('mousedown', (e) => e.stopPropagation()); el.addEventListener('keydown', (e) => e.stopPropagation()); }
      bar.appendChild(h('span', { class: 'tag', text: '总预算' })); bar.appendChild(budgetIn);
      bar.appendChild(h('span', { class: 'tag', text: '内存 MB' })); bar.appendChild(memIn);
      bar.appendChild(h('span', { class: 'tag', text: '存储 MB' })); bar.appendChild(stoIn);
      bar.appendChild(h('span', { class: 'tag', text: '时间速率' })); bar.appendChild(rateIn);
      bar.appendChild(h('button', { class: 'btn primary', 'data-testid': 'tasks-apply', text: '应用', onclick: () => apply() }));
      bar.appendChild(h('button', { class: 'btn', 'data-testid': 'tasks-suspend', text: '挂起', onclick: () => ctl('suspend') }));
      bar.appendChild(h('button', { class: 'btn', 'data-testid': 'tasks-resume', text: '继续', onclick: () => ctl('resume') }));
      bar.appendChild(h('button', { class: 'btn danger', 'data-testid': 'tasks-kill', text: '结束', onclick: () => ctl('kill') }));
      bar.appendChild(h('button', { class: 'btn', 'data-testid': 'tasks-step', text: '单步', onclick: () => stepRoot() }));

      function apply() {
        k.budget = Math.max(1000, parseInt(budgetIn.value, 10) || k.budget);
        k.memLimit = Math.max(16, parseInt(memIn.value, 10) || 64) * 1048576;
        k.storageLimit = Math.max(16, parseInt(stoIn.value, 10) || 64) * 1048576;
        k.rate = Math.max(0.05, parseFloat(rateIn.value) || 1);
        wm.notify('设置已应用', '总预算 ' + k.budget + ' 指令/步，速率 ' + k.rate + '×');
        render();
      }
      function stepRoot() {
        if (!k.paused) { wm.notify('无法单步', '请先暂停根系统（根系统暂停后整个系统停止推进）'); return; }
        k.stepReq = true;
      }
      function ctl(cmd) {
        const p = k.procs.get(st.sel);
        if (!p) { wm.notify('未选择进程', '请先在列表中选择一个进程'); return; }
        if (p.kind === 'carrier') {
          if (cmd === 'suspend') k.systemCtl(p.sys, 'pause', null);
          else if (cmd === 'resume') k.systemCtl(p.sys, 'resume', null);
          else k.systemCtl(p.sys, 'shutdown', null);
        } else {
          k.handleSyscall ? 0 : 0;
          if (cmd === 'suspend') k.procCtl(p.pid, 'suspend');
          else if (cmd === 'resume') k.procCtl(p.pid, 'resume');
          else k.killTree(p.pid);
        }
        render();
      }

      function render() {
        const cfg = k.config();
        const rows = [];
        for (const pid of k.order) {
          const p = k.procs.get(pid);
          const info = p.native ? { mem: p.native.mem ? p.native.mem() : 0 } : VM.devCall(k.m, null, 'dev_proc_info', ['outer', p.pid]);
          rows.push({ p, mem: info ? info.get('mem') : 0 });
        }
        const tbl = h('table', { class: 'tasks-table' });
        tbl.appendChild(h('thead', {}, [h('tr', {}, ['进程', '类型', '状态', '本步消耗', '累计指令', '剩余工作', '内存', '错误/结果', '额度', '操作'].map(x => h('th', { text: x })))]));
        const tb = h('tbody');
        for (const r of rows) {
          const p = r.p;
          const tr = h('tr', { class: p.pid === st.sel ? 'sel' : '', 'data-testid': 'tasks-row', 'data-pid': String(p.pid), 'data-target-system-id': p.sys || undefined });
          const kind = p.kind === 'carrier' ? '子系统承载进程' : (p.native ? '应用' : (p.kind === 'compiler' ? '编译器' : '自定义进程'));
          const remain = p.work > 0 ? Math.max(0, p.work - p.done) : 0;
          const qIn = h('input', { class: 'input', 'data-testid': 'tasks-quota', value: String(p.quota), style: 'width:5rem;' });
          qIn.addEventListener('mousedown', (e) => e.stopPropagation());
          qIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { p.quota = Math.max(100, parseInt(qIn.value, 10) || p.quota); if (p.sys) k.systemCtl(p.sys, 'grant', p.quota); render(); } });
          tr.appendChild(h('td', {}, [h('b', { text: p.name }), p.ppid ? h('span', { class: 'muted', text: ' ← ' + p.ppid }) : null]));
          tr.appendChild(h('td', { text: kind }));
          tr.appendChild(h('td', {}, [h('span', { class: 'tag ' + (p.state === 'error' ? 'err' : (p.state === 'ready' || p.state === 'running' ? 'ok' : 'warn')), text: p.state })]));
          tr.appendChild(h('td', { text: String(p.used) }));
          tr.appendChild(h('td', { text: String(p.total) }));
          tr.appendChild(h('td', { text: p.work > 0 ? (remain + ' / ' + p.work) : '—' }));
          tr.appendChild(h('td', { text: UI.fmtSize(r.mem) }));
          tr.appendChild(h('td', { text: p.err ? ('错误：' + String(p.err).slice(0, 40)) : (p.result !== null && p.result !== undefined ? String(p.result).slice(0, 40) : '') }));
          tr.appendChild(h('td', {}, [qIn]));
          tr.appendChild(h('td', {}, [
            h('button', { class: 'btn', 'data-testid': 'tasks-row-suspend', text: '挂起', onclick: (e) => { e.stopPropagation(); st.sel = p.pid; ctl('suspend'); } }),
            h('button', { class: 'btn', 'data-testid': 'tasks-row-resume', text: '继续', onclick: (e) => { e.stopPropagation(); st.sel = p.pid; ctl('resume'); } }),
            h('button', { class: 'btn danger', 'data-testid': 'tasks-row-kill', text: '结束', onclick: (e) => { e.stopPropagation(); st.sel = p.pid; ctl('kill'); } })
          ]));
          tr.addEventListener('mousedown', () => { st.sel = p.pid; for (const c of tb.children) c.classList.toggle('sel', c === tr); });
          tb.appendChild(tr);
        }
        tbl.appendChild(tb);
        tableWrap.textContent = '';
        tableWrap.appendChild(tbl);
        status.textContent = '';
        status.appendChild(h('span', { text: '总预算 ' + cfg.budget + ' 指令/步' }));
        status.appendChild(h('span', { text: '内存 ' + UI.fmtSize(cfg.memUsed) + ' / ' + UI.fmtSize(cfg.memLimit) }));
        status.appendChild(h('span', { text: '存储 ' + UI.fmtSize(cfg.storageUsed) + ' / ' + UI.fmtSize(cfg.storageLimit) }));
        status.appendChild(h('span', { text: '进程 ' + cfg.procs }));
        status.appendChild(h('span', { text: '逻辑步 ' + cfg.step }));
      }
      const iv = setInterval(render, 500);
      win.onClose = () => { clearInterval(iv); return true; };
      render();
      return win;
    }
  }

  root.TasksApp = TasksApp;
})(typeof window !== 'undefined' ? window : globalThis);
