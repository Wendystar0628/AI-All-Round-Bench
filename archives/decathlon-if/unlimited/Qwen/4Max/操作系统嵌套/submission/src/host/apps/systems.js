'use strict';
// 根系统管理器：创建/暂停/继续/单步/调速/重启/关闭直属子系统，快照/恢复/分叉，打开子桌面。
const { el, iconEl } = require('../desktop.js');

class SystemsApp {
  constructor(os) {
    this.os = os;
    this.win = null;
    this._last = 0;
    os.on('change', () => { if (this.win) this.render(); });
    os.on('tick', () => { if (this.win && Date.now() - this._last > 700) { this._last = Date.now(); this.render(); } });
  }
  reset() { if (this.win) { this.os.desktop.removeWin(this.win); this.win = null; } }
  open() {
    if (this.win) { this.os.desktop.focusWin(this.win.id); this.render(); return; }
    const w = this.os.desktop.createWindow({ appId: 'systems', title: '系统管理 · Outer', w: 640, h: 520 });
    this.win = w;
    const body = el('div', 'app-body');
    const toolbar = el('div', 'app-toolbar');
    const newBtn = el('button', 'btn small primary');
    newBtn.dataset.testid = 'system-new';
    newBtn.appendChild(iconEl('plus', 13, 'currentColor'));
    newBtn.appendChild(document.createTextNode('新建子系统'));
    newBtn.onclick = () => this.createChild();
    const openWin = el('button', 'btn small');
    openWin.textContent = '打开子桌面';
    openWin.onclick = () => { const c = this.firstRunning(); if (c) this.os.desktop.openSystemWindow(c); };
    toolbar.append(newBtn, openWin);
    const scroll = el('div', 'app-scroll');
    const tree = el('div', 'sys-tree');
    scroll.appendChild(tree);
    body.append(toolbar, scroll);
    w.contentEl.appendChild(body);
    w._tree = tree;
    w.onClose = () => { this.win = null; };
    this.render();
  }
  firstRunning() {
    for (const c of this.os.instances.values()) if (c.parentId === 'outer' && c.state === 'running') return c;
    return null;
  }
  async createChild() {
    const r = await this.os.createSubsystem(this.os.root, null);
    if (r && r.ok) {
      const child = this.os.instances.get(r.id);
      this.os.notifyRoot('子系统', '已创建 ' + (child ? child.name : r.id));
      if (child) this.os.desktop.openSystemWindow(child);
    } else {
      this.os.notifyRoot('创建失败', (r && r.error) || '未知错误');
    }
    this.render();
  }
  children() {
    return Array.from(this.os.instances.values()).filter(c => c.parentId === 'outer');
  }
  render() {
    if (!this.win) return;
    const tree = this.win._tree;
    tree.innerHTML = '';
    const kids = this.children();
    if (!kids.length) {
      const e = el('div', 'lbl');
      e.style.cssText = 'padding:20px;text-align:center;';
      e.textContent = '还没有直属子系统。点击“新建子系统”创建，子桌面将在新窗口中打开。';
      tree.appendChild(e);
      return;
    }
    for (const c of kids) {
      const card = el('div', 'sys-card');
      card.dataset.systemId = c.id;
      const head = el('div', 'sc-head');
      head.appendChild(iconEl('layers', 18, '#f5b942', '#8b5cf6'));
      const name = el('span', 'sc-name'); name.textContent = c.name;
      const state = el('span', 'sc-state');
      const st = c.state === 'kernelError' ? '内核错误' : (c.effectivePaused() ? '已暂停' : '运行中');
      state.textContent = st;
      state.style.background = c.state === 'kernelError' ? 'rgba(255,138,148,0.18)' : (c.effectivePaused() ? 'rgba(245,185,66,0.18)' : 'rgba(125,216,143,0.18)');
      state.style.color = c.state === 'kernelError' ? '#ff8a94' : (c.effectivePaused() ? '#f5b942' : '#7dd88f');
      const depth = el('span', 'lbl'); depth.textContent = 'L' + c.depth;
      head.append(name, state, depth);
      const meta = el('div', 'sc-meta');
      meta.textContent = 't=' + c.clock.toFixed(1) + 's · ×' + c.speed + ' · 累计 ' + c.totalWork + ' 指令 · 内核 ' + c.kernelWorkTotal + ' / 用户 ' + c.userWorkTotal + (c.error ? ' · ' + c.error : '');
      const btns = el('div', 'sc-btns');
      const mk = (label, testid, fn, danger) => {
        const b = el('button', 'btn small' + (danger ? ' danger' : ''));
        if (testid) { b.dataset.testid = testid; b.dataset.targetSystemId = c.id; }
        b.textContent = label;
        b.onclick = fn;
        btns.appendChild(b);
        return b;
      };
      mk('打开桌面', null, () => this.os.desktop.openSystemWindow(c));
      if (c.effectivePaused()) mk('继续', 'system-resume', () => this.cmd(c, 'resume'));
      else mk('暂停', 'system-pause', () => this.cmd(c, 'pause'));
      mk('单步', 'system-step', () => this.cmd(c, 'step'));
      mk('调速', 'system-speed', () => { const next = c.speed >= 4 ? 0.5 : c.speed * 2; this.cmd(c, 'speed', { value: next }); });
      mk('重启', 'system-restart', () => this.cmd(c, 'restart'));
      mk('快照', 'system-snapshot', () => this.snapshot(c));
      mk('恢复', 'system-restore', () => this.restorePick(c));
      mk('分叉', 'system-fork', () => this.cmd(c, 'fork'));
      mk('内核', 'kernel-open', () => this.os.apps.editor.openFile('/System/kernel.os'));
      mk('关闭', 'system-stop', () => this.os.desktop.confirm('停止子系统', '停止 ' + c.name + ' 将结束其中全部程序与后代系统。已保存的快照仍可重新打开。确定停止？', () => this.cmd(c, 'shutdown')), true);
      card.append(head, meta, btns);
      if (c.state === 'kernelError') {
        const err = el('div', 'lbl');
        err.dataset.testid = 'kernel-error';
        err.dataset.systemId = c.id;
        err.style.cssText = 'color:#ff8a94;margin-top:6px;font-family:var(--mono);font-size:11px;';
        err.textContent = '内核错误：' + c.error + '（修改 /System/kernel.os 后重启）';
        card.appendChild(err);
      }
      tree.appendChild(card);
    }
  }
  cmd(c, cmd, args) {
    const r = this.os.childCommand(this.os.root, c, cmd, args || {});
    if (r && r.ok === false) this.os.notifyRoot('操作失败', r.error);
    else if (cmd === 'step' && r && r.ok) this.os.notifyRoot('单步', '单步 1/30 秒，消耗 ' + r.work + ' 指令');
    this.render();
    return r;
  }
  snapshot(c) {
    const r = this.os.childCommand(this.os.root, c, 'snapshot', {});
    if (!r.ok) { this.os.notifyRoot('快照失败', r.error); return; }
    this.os.rootEnsureDir('/Snapshots');
    const fname = '/Snapshots/' + c.name + '-' + Math.floor(this.os.root.clock) + '.ossnap';
    this.os.rootFS[fname] = { dir: false, content: r.data };
    this.os.onRootFSChanged();
    this.os.notifyRoot('快照', '已保存 ' + fname + '（' + r.size + ' 字节）');
  }
  restorePick(c) {
    const snaps = Object.keys(this.os.rootFS).filter(p => p.startsWith('/Snapshots/') && p.endsWith('.ossnap'));
    const mask = el('div', 'dialog-mask');
    const dlg = el('div', 'dialog');
    dlg.innerHTML = '<h3>恢复快照到 ' + c.name + '</h3>';
    const list = el('div');
    list.style.cssText = 'max-height:240px;overflow:auto;margin-bottom:14px;';
    if (!snaps.length) list.innerHTML = '<p>/Snapshots 中没有快照文件</p>';
    for (const p of snaps) {
      const b = el('button', 'ctx-item');
      b.dataset.testid = 'snapshot-item';
      b.textContent = p;
      b.onclick = () => {
        mask.remove();
        const r = this.os.childCommand(this.os.root, c, 'restore', { data: this.os.rootFS[p].content });
        this.os.notifyRoot(r.ok ? '快照恢复' : '恢复失败', r.ok ? '已从 ' + p + ' 恢复' : r.error);
        this.render();
      };
      list.appendChild(b);
    }
    const btns = el('div', 'dlg-btns');
    const cancel = el('button', 'btn'); cancel.textContent = '取消'; cancel.onclick = () => mask.remove();
    btns.appendChild(cancel);
    dlg.append(list, btns);
    mask.appendChild(dlg);
    this.os.desktop.overlaysEl.appendChild(mask);
  }
}

module.exports = { SystemsApp };
