/* 根系统「子系统管理」：新建、暂停、继续、单步、调速、重启、关闭直属子系统，
 * 创建快照、恢复与分叉，并显示系统树的父子关系、运行状态与系统归属。 */
(function (root) {
  'use strict';
  const UI = root.UI;
  const VM = root.NSVM;
  const h = UI.h;

  class SysMgrApp {
    static open(wm, opts) {
      const k = wm.k;
      const native = { path: '/apps/systems', mem: () => 0, slice: () => 0, suspend() { }, resume() { }, onEnd() { } };
      const bar = h('div', { class: 'toolbar' });
      const nameIn = h('input', { class: 'input', 'data-testid': 'system-name', value: '', placeholder: '子系统名称（可留空）', style: 'width:10rem;' });
      nameIn.addEventListener('mousedown', (e) => e.stopPropagation());
      nameIn.addEventListener('keydown', (e) => e.stopPropagation());
      bar.appendChild(nameIn);
      bar.appendChild(h('button', { class: 'btn primary', 'data-testid': 'system-new', text: '新建子系统', onclick: () => create() }));
      bar.appendChild(h('button', { class: 'btn', 'data-testid': 'system-refresh', text: '刷新', onclick: () => render() }));
      const body = h('div', { class: 'scroll', style: 'flex:1;' });
      const status = h('div', { class: 'statusbar' });
      const wrap = h('div', { class: 'tasks' }, [bar, body, status]);
      const win = wm.createWindow({ app: 'systems', title: '子系统管理', icon: 'systems', w: 900, h: 560, native, minW: 560, minH: 320 });
      win.content.appendChild(wrap);
      native.pid = win.native.pid;

      function create() {
        const nm = nameIn.value.trim() || ('子系统 ' + (k.sysOrder.length + 1));
        const r = k.systemCreate(nm, VM.obj([['w', 900], ['h', 560]]));
        if (!r.ok) { wm.notify('创建失败', r.err || '未知错误'); return; }
        nameIn.value = '';
        wm.notify('子系统已创建', r.id + ' 正在启动');
        wm.openSystemWindow(r.id, nm + '（' + r.id + '）');
        setTimeout(render, 200);
      }
      function allSystems() {
        const out = [];
        const walk = (mid, parent, depth) => {
          const m = VM.Host.machines.get(mid);
          if (!m) return;
          const s = k.systems.get(mid) || { id: mid, name: m.name, pid: m.owner, state: m.paused ? 'paused' : 'running', grant: 0, kernel: '' };
          const info = VM.devCall(k.m, null, 'dev_machine_get', [mid]);
          out.push({ id: mid, name: m.name, parent, depth, state: s.state, pid: m.owner, err: info ? info.get('err') : null,
            time: m.time, rate: m.rate, paused: m.paused, procs: m.procs.size, mem: VM.devCall(k.m, null, 'dev_machine_mem', [mid]),
            direct: parent === 'outer' });
          for (const c of m.children) walk(c, mid, depth + 1);
        };
        for (const id of k.sysOrder) walk(id, 'outer', 1);
        return out;
      }
      function render() {
        const list = allSystems();
        body.textContent = '';
        const tbl = h('table', { class: 'tasks-table' });
        tbl.appendChild(h('thead', {}, [h('tr', {}, ['系统', '父系统', '状态', '进程', '内存', '虚拟时间', '速率', '承载进程', '操作'].map(x => h('th', { text: x })))]));
        const tb = h('tbody');
        for (const s of list) {
          const tr = h('tr', { 'data-testid': 'system-row', 'data-target-system-id': s.id });
          tr.appendChild(h('td', {}, [h('span', { style: 'padding-left:' + ((s.depth - 1) * 1.2) + 'rem;', text: (s.depth > 1 ? '└ ' : '') + s.name + '（' + s.id + '）' })]));
          tr.appendChild(h('td', { text: s.parent }));
          tr.appendChild(h('td', {}, [h('span', { class: 'tag ' + (s.err ? 'err' : (s.state === 'running' ? 'ok' : 'warn')), text: s.err ? '内核错误' : s.state })]));
          tr.appendChild(h('td', { text: String(s.procs) }));
          tr.appendChild(h('td', { text: UI.fmtSize(s.mem) }));
          tr.appendChild(h('td', { text: UI.fmtTime(s.time) }));
          const rateIn = h('input', { class: 'input', 'data-testid': 'system-rate', 'data-target-system-id': s.id, value: String(s.rate), style: 'width:4rem;' });
          rateIn.addEventListener('mousedown', (e) => e.stopPropagation());
          rateIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { k.systemCtl(s.id, 'rate', parseFloat(rateIn.value) || 1); render(); } });
          tr.appendChild(h('td', {}, [rateIn]));
          tr.appendChild(h('td', { text: s.pid ? ('pid ' + s.pid) : '—' }));
          const ops = h('td', { class: 'row', style: 'flex-wrap:wrap;' });
          const B = (tid, label, fn, cls) => {
            const b = h('button', { class: 'btn ' + (cls || ''), 'data-testid': tid, 'data-target-system-id': s.id, text: label, onclick: (e) => { e.stopPropagation(); fn(); } });
            ops.appendChild(b); return b;
          };
          if (s.direct) {
            B('system-pause', '暂停', () => { k.systemCtl(s.id, 'pause', null); render(); });
            B('system-resume', '继续', () => { k.systemCtl(s.id, 'resume', null); render(); });
            B('system-step', '单步', () => { const r = k.systemCtl(s.id, 'step', null); if (!r.ok) wm.notify('无法单步', r.err); render(); });
            B('system-restart', '重启', () => { k.systemCtl(s.id, 'restart', null); wm.notify('已重启', s.id + ' 重新载入内核源文件'); setTimeout(render, 300); });
            B('system-stop', '关闭', () => { k.systemCtl(s.id, 'shutdown', null); wm.notify('已关闭', s.id + ' 及其后代已停止'); render(); });
            B('system-snapshot', '快照', () => { const r = k.systemCtl(s.id, 'snapshot', null); wm.notify(r.ok ? '快照已保存' : '快照失败', r.ok ? r.path + '（' + UI.fmtSize(r.size) + '）' : r.err); render(); });
            B('system-window', '打开窗口', () => wm.openSystemWindow(s.id, s.name + '（' + s.id + '）'));
            B('kernel-open', '内核源文件', () => wm.openApp('editor', { path: '/Systems/' + s.id + '/kernel.k' }));
          }
          tr.appendChild(ops);
          tb.appendChild(tr);
        }
        tbl.appendChild(tb);
        body.appendChild(tbl);

        // 快照列表
        const snaps = k.list('/Snapshots').filter(x => x.type === 'f');
        const sg = h('div', { class: 'set-group', style: 'margin:0.6rem;' }, [h('h4', { text: '快照（保存在根系统文件系统 /Snapshots）' })]);
        if (!snaps.length) sg.appendChild(h('div', { class: 'muted', text: '还没有快照。选中一个直属子系统后点「快照」。' }));
        for (const sp of snaps) {
          const row = h('div', { class: 'row', style: 'margin-bottom:0.3rem;' }, [
            h('span', { class: 'grow', text: sp.name + '（' + UI.fmtSize(sp.size) + '）' }),
            h('button', { class: 'btn', 'data-testid': 'snapshot-restore', 'data-file-path': sp.path, text: '恢复到原实例', onclick: () => { const sid = sp.name.split('-')[0]; const r = k.systemCtl(sid, 'restore', sp.path); wm.notify(r.ok ? '已恢复' : '恢复失败', r.ok ? sid + ' 已从快照恢复' : r.err); render(); } }),
            h('button', { class: 'btn', 'data-testid': 'snapshot-fork', 'data-file-path': sp.path, text: '分叉为新子树', onclick: () => { const sid = sp.name.split('-')[0]; const r = k.systemCtl(sid, 'fork', sp.path); if (r.ok) { wm.notify('已分叉', '新实例 ' + r.id); wm.openSystemWindow(r.id, '分叉 ' + r.id); } else wm.notify('分叉失败', r.err); render(); } }),
            h('button', { class: 'btn', 'data-testid': 'snapshot-export', 'data-file-path': sp.path, text: '保存到本机', onclick: async () => { const r = await root.hostAPI.pickSave({ title: '保存快照到本机', name: sp.name, text: k.read(sp.path) }); if (r && r.path) wm.notify('已保存', r.path); } })
          ]);
          sg.appendChild(row);
        }
        const imp = h('button', { class: 'btn', 'data-testid': 'snapshot-import', text: '从本机导入快照', onclick: async () => {
          const r = await root.hostAPI.pickOpen({ title: '导入快照' });
          if (!r || r.error) return;
          const name = r.name.endsWith('.snap') ? r.name : r.name + '.snap';
          k.write('/Snapshots/' + name, r.text);
          wm.notify('已导入快照', '/Snapshots/' + name);
          render();
        } });
        sg.appendChild(imp);
        body.appendChild(sg);

        // 内核错误
        for (const s of list) {
          if (s.err) body.appendChild(h('div', { class: 'set-group', 'data-testid': 'kernel-error', 'data-target-system-id': s.id, style: 'margin:0.6rem;border:1px solid var(--danger);' }, [
            h('h4', { text: '内核错误 · ' + s.id }),
            h('div', { class: 'muted', text: String(s.err) }),
            h('div', { class: 'muted', text: '在父系统编辑器中修正 /Systems/' + s.id + '/kernel.k 后点击「重启」。' })
          ]));
        }
        status.textContent = '';
        status.appendChild(h('span', { text: '系统 ' + list.length + ' 个' }));
        status.appendChild(h('span', { text: '总预算 ' + k.budget + ' 指令/步' }));
        status.appendChild(h('span', { text: '根系统逻辑步 ' + k.stepCount }));
      }
      const iv = setInterval(render, 700);
      win.onClose = () => { clearInterval(iv); return true; };
      render();
      return win;
    }
  }

  root.SysMgrApp = SysMgrApp;
})(typeof window !== 'undefined' ? window : globalThis);
