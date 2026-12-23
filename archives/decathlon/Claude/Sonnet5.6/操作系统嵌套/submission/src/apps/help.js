// 操作说明：随系统交付的中文手册，可随时打开。
import { h, button } from '../desktop/dom.js';

// 轻量排版：标题、列表、代码块、表格与段落
export function renderDoc(text) {
  const root = h('article', { class: 'doc' });
  const lines = String(text || '').split('\n');
  let i = 0;
  const inline = (el, s) => {
    const parts = s.split(/(`[^`]+`|\*\*[^*]+\*\*)/);
    for (const p of parts) {
      if (p.startsWith('`') && p.endsWith('`') && p.length > 1) el.append(h('code', { text: p.slice(1, -1) }));
      else if (p.startsWith('**') && p.endsWith('**') && p.length > 3) el.append(h('b', { text: p.slice(2, -2) }));
      else if (p) el.append(p);
    }
    return el;
  };
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('```')) {
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) buf.push(lines[i++]);
      i++;
      root.append(h('pre', { text: buf.join('\n') }));
      continue;
    }
    const m = /^(#{1,4})\s+(.*)$/.exec(line);
    if (m) { root.append(inline(h('h' + m[1].length, { id: 'h-' + i }), m[2])); i++; continue; }
    if (/^\s*[-*]\s+/.test(line)) {
      const ul = h('ul');
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) ul.append(inline(h('li'), lines[i++].replace(/^\s*[-*]\s+/, '')));
      root.append(ul);
      continue;
    }
    if (line.startsWith('|')) {
      const table = h('table');
      let row = 0;
      while (i < lines.length && lines[i].startsWith('|')) {
        const cells = lines[i++].split('|').slice(1, -1).map((c) => c.trim());
        if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
        table.append(h('tr', {}, cells.map((c) => inline(h(row === 0 ? 'th' : 'td'), c))));
        row++;
      }
      root.append(table);
      continue;
    }
    if (line.trim()) root.append(inline(h('p'), line));
    i++;
  }
  return root;
}

export default {
  id: 'help', name: '操作说明', icon: 'help', desc: '中文使用手册', width: 760, height: 560, minW: 420, minH: 300,
  single: true,
  mount(ctx) {
    const { os } = ctx;
    const text = os.fs.read('/Documents/说明.txt') || '（说明文件不存在，可从项目的 docs 目录查看）';
    const doc = renderDoc(text);
    const toc = h('nav', { class: 'side toc' }, [...doc.querySelectorAll('h2')].map((e) => h('button', { type: 'button', class: 'side-item', text: e.textContent, onclick: () => e.scrollIntoView({ block: 'start' }) })));
    const scroller = h('div', { class: 'doc-scroll scroll' }, doc);
    ctx.body.append(h('div', { class: 'app-col' },
      h('div', { class: 'toolbar' }, button('在编辑器中打开', { icon: 'editor', onclick: () => os.wm.launch('editor', { path: '/Documents/说明.txt' }) })),
      h('div', { class: 'app-row' }, toc, scroller)));
    return {};
  },
};
