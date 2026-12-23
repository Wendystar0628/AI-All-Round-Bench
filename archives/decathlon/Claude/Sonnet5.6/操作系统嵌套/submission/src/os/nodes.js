// 系统实例（节点）登记：全局编号 inner-N、父子关系、显示内容。
// 程序里只保存本地子系统键；全局身份由这里分配，分叉时自然得到新身份。

export const newDisplayState = () => ({ layout: [], surfaces: {}, scenes: {}, error: null });

export class Nodes {
  constructor() { this.reset(); }

  reset() {
    this.next = 1;
    this.root = { id: 'outer', key: '', parent: null, children: new Map(), disp: newDisplayState(), level: 0, state: 'running' };
    this.byId = new Map([['outer', this.root]]);
  }

  child(parent, key) {
    let n = parent.children.get(key);
    if (!n) {
      n = { id: 'inner-' + this.next++, key, parent, children: new Map(), disp: newDisplayState(), level: parent.level + 1, state: 'running' };
      parent.children.set(key, n);
      this.byId.set(n.id, n);
    }
    return n;
  }

  find(from, path) {
    let n = from;
    for (const k of path) {
      n = n.children.get(k);
      if (!n) return null;
    }
    return n;
  }

  resolve(from, path) {
    let n = from;
    for (const k of path) n = this.child(n, k);
    return n;
  }

  path(node) {
    const out = [];
    for (let n = node; n && n.parent; n = n.parent) out.unshift(n.key);
    return out;
  }

  release(parent, key) {
    const n = parent.children.get(key);
    if (!n) return;
    const drop = (x) => { for (const c of x.children.values()) drop(c); this.byId.delete(x.id); };
    drop(n);
    parent.children.delete(key);
  }

  // 子树中的全部节点
  all(from = this.root, out = []) {
    out.push(from);
    for (const c of from.children.values()) this.all(c, out);
    return out;
  }

  saveTree(node) {
    return {
      key: node.key,
      disp: JSON.parse(JSON.stringify(node.disp)),
      children: [...node.children.values()].map((c) => this.saveTree(c)),
    };
  }

  loadTree(node, saved) {
    node.disp = JSON.parse(JSON.stringify(saved.disp));
    const keep = new Set(saved.children.map((c) => c.key));
    for (const k of [...node.children.keys()]) if (!keep.has(k)) this.release(node, k);
    for (const c of saved.children) this.loadTree(this.child(node, c.key), c);
  }
}
