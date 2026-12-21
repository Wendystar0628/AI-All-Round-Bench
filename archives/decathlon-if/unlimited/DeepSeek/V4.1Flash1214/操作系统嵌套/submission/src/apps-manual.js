import { h, clear, icon, iconEl, esc } from './ui.js';
import { renderMarkdown, extractHeadings } from './markdown.js';

export class ManualApp {
  constructor(os, win, wv, container) {
    this.os = os; this.win = win; this.wv = wv; this.system = os.systems.get(win.systemId);
    this.el = h('div', { class: 'manual-app' });
    container.appendChild(this.el);
    this._render();
  }
  _manualText() {
    try { if (this.system.vfs.exists('/Documents/操作说明.md')) return this.system.vfs.readFile('/Documents/操作说明.md'); } catch (e) { /* ignore */ }
    return this.os.assets.manualText;
  }
  _render() {
    const md = this._manualText();
    const headings = extractHeadings(md).filter((x) => x.level === 2 || x.level === 3);
    this.el.innerHTML = '';
    const hero = h('div', { class: 'manual-hero' });
    hero.innerHTML = `<div class="manual-hero-ico">${icon('manual')}</div>
      <div class="manual-hero-text"><div class="manual-kicker">NESTED OS · 操作说明</div>
      <h1>程序、内核与嵌套系统手册</h1>
      <p>当前系统 <b>${esc(this.system.id)}</b> · 深度 L${this.system.depth() + 1} · 文档路径 <code>/Documents/操作说明.md</code></p></div>
      <div class="manual-hero-tools"></div>`;
    const tools = hero.querySelector('.manual-hero-tools');
    const openBtn = h('button', { class: 'ui-btn subtle', type: 'button', html: `${icon('edit')}<span>在编辑器中打开</span>`, attrs: { 'aria-label': '在编辑器中打开操作说明' } });
    openBtn.addEventListener('click', () => this.os.openEditor(this.system, { filePath: '/Documents/操作说明.md' }));
    tools.appendChild(openBtn);
    const wrap = h('div', { class: 'manual-body' });
    const side = h('nav', { class: 'manual-toc', attrs: { 'aria-label': '文档目录' } });
    side.appendChild(h('div', { class: 'manual-toc-title', text: '目录' }));
    for (const hd of headings) {
      const b = h('button', { class: `toc-item level-${hd.level}`, type: 'button', text: hd.text });
      b.addEventListener('click', () => {
        const target = content.querySelector('#' + CSS.escape(hd.id));
        if (target) content.scrollTo({ top: target.offsetTop - 16, behavior: 'smooth' });
      });
      side.appendChild(b);
    }
    const content = h('article', { class: 'manual-content' });
    content.innerHTML = renderMarkdown(md);
    wrap.append(side, content);
    this.el.append(hero, wrap);
    this.contentEl = content;
  }
  tickUi() {}
  onRestored() { this._render(); }
  destroy() {}
}
