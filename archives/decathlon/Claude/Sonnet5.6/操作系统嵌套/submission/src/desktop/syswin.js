// 根桌面上的子系统窗口：工具栏（暂停、单步、倍率、重启、快照等）与嵌套屏幕。
import { h, icon, button } from './dom.js';
import { STEP_MS } from '../os/kernel.js';

const STATE_NAMES = { running: '运行中', paused: '已暂停', stopped: '已停止', error: '内核错误', compiling: '编译内核中' };
export const RATES = [0.25, 0.5, 1, 2, 4];

export class SystemWindows {
  constructor(wm) {
    this.wm = wm;
    this.byKey = new Map();
  }

  clear() { this.byKey.clear(); }

  get kernel() { return this.wm.os.kernel; }

  sync() {
    const live = new Set();
    for (const c of this.kernel.children()) {
      live.add(c.key);
      let win = this.byKey.get(c.key);
      if (!win) win = this.open(c);
      this.update(win, c);
    }
    for (const [key, win] of this.byKey) {
      if (!live.has(key)) {
        this.byKey.delete(key);
        win.canClose = null;
        this.wm.close(win, true);
      }
    }
  }

  open(c) {
    const wm = this.wm;
    const os = wm.os;
    const a = wm.area();
    const key = c.key;
    const sys = c.sysName;
    const w = Math.round(Math.min(a.w - 40, Math.max(640, a.w * 0.72)));
    const ht = Math.round(Math.min(a.h - 10, Math.max(420, a.h * 0.9)));
    const n = this.byKey.size;
    const win = wm.create({
      appId: 'system', kind: 'system', icon: 'systems', title: sys + ' · 子系统', className: 'system-win',
      level: 'L2', levelTitle: '第 2 层子系统桌面',
      rect: { x: Math.max(0, a.w - w - 14 - n * 34), y: Math.min(8 + n * 30, a.h - ht), w, h: ht }, minW: 420, minH: 300,
      attrs: { 'data-target-system-id': sys },
    });
    win.sysName = sys;
    win.key = key;
    this.byKey.set(key, win);

    const act = (op, arg) => {
      const r = this.kernel.childControl(key, op, arg);
      if (r && r.err) os.notify(sys, r.err, 'error');
    };
    const tool = (testid, label, ic, fn) => {
      const b = button(label, { testid, icon: ic, ghost: true, class: 'tool', onclick: fn, title: label });
      b.setAttribute('data-target-system-id', sys);
      return b;
    };
    const t = {
      pause: tool('system-pause', '暂停', 'pause', () => act('pause')),
      resume: tool('system-resume', '继续', 'play', () => act('resume')),
      step: tool('system-step', '单步', 'step', () => act('step', STEP_MS)),
      rate: tool('system-rate', '1×', 'speed', () => {
        const r = t.rate.getBoundingClientRect();
        const cur = this.kernel.childByKey(key)?.rate;
        wm.menu(r.left, r.bottom + 2, RATES.map((x) => ({ label: x + '× 时间倍率', value: String(x), checked: x === cur, action: () => act('rate', x), attrs: { 'data-target-system-id': sys } })));
      }),
      restart: tool('system-restart', '重启', 'restart', () => act('restart')),
      stop: tool('system-stop', '停止', 'stop', () => act('stop')),
      start: tool('system-start', '启动', 'play', () => act('start')),
      snapshot: tool('system-snapshot', '快照', 'snapshot', () => this.snapshot(win)),
      restore: tool('system-restore', '恢复', 'restore', () => this.pickSnapshot(win, false)),
      fork: tool('system-fork', '分叉', 'fork', () => this.pickSnapshot(win, true)),
      kernel: tool('kernel-open', '内核', 'kernel', () => this.openKernel(sys)),
    };
    const status = h('span', { class: 'sys-status' });
    const bar = h('div', { class: 'sys-toolbar' }, Object.values(t), h('span', { class: 'spacer' }), status);
    const content = h('div', { class: 'sys-content', 'data-system-id': sys });
    const veil = h('div', { class: 'veil', hidden: '' });
    const stage = h('div', { class: 'sys-stage' }, content, veil);
    win.body.append(bar, stage);
    win.tools = t;
    win.status = status;
    win.veil = veil;
    win.veilKey = '';
    const node = os.nodes.child(os.nodes.root, key);
    const screen = os.display.mountScreen(node, content, () => [content.clientWidth, content.clientHeight]);
    const detach = os.input.attach(content, (ev) => this.kernel.childInput(key, ev));
    win.forwardEl = content;
    let last = '';
    const report = () => {
      if (win.state === 'min') return;
      const cw = content.clientWidth, ch = content.clientHeight;
      if (cw > 0 && ch > 0 && last !== cw + 'x' + ch) {
        last = cw + 'x' + ch;
        this.kernel.resizeChild(key, cw, ch);
      }
      // 窄窗口只保留图标，文字仍作为提示与辅助名称
      bar.classList.toggle('compact', win.w < 860);
      os.display.schedule();
    };
    win.resizers.push(report);
    win.closers.push(() => { detach(); screen.destroy(); this.byKey.delete(key); });
    win.canClose = async () => {
      const r = await wm.dialog(win, {
        title: '关闭子系统 ' + sys + '？',
        message: '它的进程、下级系统和桌面会结束，磁盘文件会被删除。需要保留状态请先快照；只想收起请用最小化。',
        buttons: [{ id: 'cancel', label: '取消' }, { id: 'min', label: '最小化' }, { id: 'ok', label: '关闭子系统', danger: true }],
      });
      if (r.button === 'min') wm.minimize(win);
      if (r.button === 'ok') {
        this.byKey.delete(key);
        this.kernel.childControl(key, 'close');
        return true;
      }
      return false;
    };
    report();
    os.input.focusElement(content);
    return win;
  }

  update(win, c) {
    const t = win.tools;
    const st = c.state;
    t.pause.hidden = st === 'paused';
    t.resume.hidden = st !== 'paused';
    t.pause.disabled = st !== 'running';
    t.step.disabled = st !== 'paused';
    t.rate.disabled = st !== 'running' && st !== 'paused';
    t.rate.querySelector('span').textContent = c.rate + '×';
    t.stop.hidden = st === 'stopped' || st === 'error';
    t.start.hidden = !(st === 'stopped' || st === 'error');
    t.snapshot.disabled = st !== 'running' && st !== 'paused';
    win.status.textContent = STATE_NAMES[st] || st;
    win.status.className = 'sys-status ' + st;
    win.el.setAttribute('data-system-state', st);
    this.wm.setTitle(win, c.sysName + ' · 子系统');

    const key = st + '|' + (c.error || '');
    if (win.veilKey === key) return;
    win.veilKey = key;
    const veil = win.veil;
    veil.textContent = '';
    veil.hidden = st === 'running';
    veil.className = 'veil ' + st;
    if (st === 'paused') {
      veil.append(h('div', { class: 'veil-badge' }, icon('pause', 14), h('span', { text: '整棵子树已暂停' })));
    } else if (st === 'compiling') {
      veil.append(h('div', { class: 'veil-card' }, h('b', { text: '正在编译内核…' }), h('span', { text: '内核源文件有改动时，需要先由系统内的编译器编译' })));
    } else if (st === 'stopped') {
      veil.append(h('div', { class: 'veil-card' }, h('b', { text: c.sysName + ' 已停止' }), h('span', { text: '磁盘文件已保留。可以重新启动，或从快照恢复。' }),
        button('启动', { primary: true, testid: 'system-start-overlay', icon: 'play', attrs: { 'data-target-system-id': c.sysName }, onclick: () => this.kernel.childControl(c.key, 'start') })));
    } else if (st === 'error') {
      veil.append(h('div', { class: 'veil-card error', 'data-testid': 'kernel-error', 'data-target-system-id': c.sysName },
        h('b', { text: '内核错误 · ' + c.sysName }),
        h('code', { text: c.error || '' }),
        h('span', { text: '父系统与其他子系统不受影响。修改内核源文件后重启即可恢复。' }),
        h('div', { class: 'veil-actions' },
          button('重启', { primary: true, testid: 'system-restart-overlay', icon: 'restart', attrs: { 'data-target-system-id': c.sysName }, onclick: () => this.kernel.childControl(c.key, 'restart') }),
          button('打开内核源文件', { testid: 'kernel-open-overlay', icon: 'kernel', attrs: { 'data-target-system-id': c.sysName }, onclick: () => this.openKernel(c.sysName) }))));
    }
  }

  openKernel(sys) {
    this.wm.launch('editor', { path: '/System/kernels/' + sys + '.ns' });
  }

  snapshot(win) {
    const os = this.wm.os;
    this.kernel.snapshotChild(win.key, (r) => {
      if (r.err) os.notify('快照失败', r.err, 'error');
      else os.notify('快照已保存', r.path, 'ok');
    });
    os.notify(win.sysName, '正在写入快照（按状态规模消耗预算）', 'info');
  }

  async pickSnapshot(win, fork) {
    const os = this.wm.os;
    const list = (os.fs.list('/Snapshots') || []).filter((e) => !e.dir && e.name.endsWith('.snap'));
    if (!list.length) { os.notify('没有快照', '先用“快照”保存一次，或用文件管理器从本机导入到 /Snapshots', 'info'); return; }
    list.sort((a, b) => b.mtime - a.mtime);
    const own = list.filter((e) => e.name.startsWith(win.sysName + '-'));
    let chosen = (own[0] || list[0]).path;
    const body = h('div', { class: 'pick-list', 'data-testid': 'snapshot-list' }, list.map((e) => {
      const row = h('button', {
        type: 'button', class: 'pick-item' + (e.path === chosen ? ' selected' : ''), 'data-testid': 'snapshot-item', 'data-file-path': e.path,
        onclick: () => { chosen = e.path; for (const x of body.children) x.classList.toggle('selected', x === row); },
      }, icon('snapshot', 14), h('span', { text: e.name }));
      return row;
    }));
    const r = await this.wm.dialog(win, {
      title: fork ? '从快照分叉出新系统' : '把 ' + win.sysName + ' 恢复到快照',
      message: fork ? '分叉得到一个新的独立系统，原系统不受影响。' : '只影响这个子系统及其下级，父系统和兄弟系统不变。',
      body, buttons: [{ id: 'cancel', label: '取消' }, { id: 'ok', label: fork ? '分叉' : '恢复', primary: true }],
    });
    if (r.button !== 'ok') return;
    const res = fork ? this.kernel.forkChild(chosen) : this.kernel.restoreChild(win.key, chosen);
    if (res && res.err) os.notify(fork ? '分叉失败' : '恢复失败', res.err, 'error');
    else os.notify(fork ? '已分叉' : '已恢复', fork ? '新系统 ' + res.name : win.sysName + ' 回到快照时刻', 'ok');
  }
}
