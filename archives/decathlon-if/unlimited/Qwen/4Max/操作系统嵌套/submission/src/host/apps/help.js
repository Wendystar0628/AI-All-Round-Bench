'use strict';
// 根系统操作说明：渲染项目内 docs/操作说明.md。
const { el } = require('../desktop.js');
const fs = require('fs');
const path = require('path');

function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function inline(s) {
  s = esc(s);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return s;
}
function mdToHtml(md) {
  const lines = md.split('\n');
  let html = '', i = 0, inCode = false, codeBuf = [], listType = null, tableBuf = [];
  const closeList = () => { if (listType) { html += '</' + listType + '>'; listType = null; } };
  const flushTable = () => {
    if (!tableBuf.length) return;
    html += '<table>';
    tableBuf.forEach((row, ri) => {
      if (ri === 1 && /^[\s|:-]+$/.test(row)) return;
      const cells = row.split('|').filter((c, ci, arr) => !(ci === 0 && c.trim() === '') && !(ci === arr.length - 1 && c.trim() === ''));
      html += '<tr>' + cells.map(c => (ri === 0 ? '<th>' : '<td>') + inline(c.trim()) + (ri === 0 ? '</th>' : '</td>')).join('') + '</tr>';
    });
    html += '</table>';
    tableBuf = [];
  };
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      if (inCode) { html += '<pre>' + esc(codeBuf.join('\n')) + '</pre>'; codeBuf = []; inCode = false; }
      else { closeList(); flushTable(); inCode = true; }
      i++; continue;
    }
    if (inCode) { codeBuf.push(line); i++; continue; }
    if (line.trim().startsWith('|')) { closeList(); tableBuf.push(line.trim()); i++; continue; }
    flushTable();
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) { closeList(); const lv = h[1].length; html += '<h' + lv + '>' + inline(h[2]) + '</h' + lv + '>'; i++; continue; }
    const ul = /^\s*[-*]\s+(.*)$/.exec(line);
    if (ul) { if (listType !== 'ul') { closeList(); html += '<ul>'; listType = 'ul'; } html += '<li>' + inline(ul[1]) + '</li>'; i++; continue; }
    const ol = /^\s*\d+\.\s+(.*)$/.exec(line);
    if (ol) { if (listType !== 'ol') { closeList(); html += '<ol>'; listType = 'ol'; } html += '<li>' + inline(ol[1]) + '</li>'; i++; continue; }
    if (line.trim() === '') { closeList(); i++; continue; }
    closeList();
    html += '<p>' + inline(line) + '</p>';
    i++;
  }
  flushTable(); closeList();
  if (inCode) html += '<pre>' + esc(codeBuf.join('\n')) + '</pre>';
  return html;
}

class HelpApp {
  constructor(os) { this.os = os; this.win = null; }
  reset() { if (this.win) { this.os.desktop.removeWin(this.win); this.win = null; } }
  open() {
    if (this.win) { this.os.desktop.focusWin(this.win.id); return; }
    const w = this.os.desktop.createWindow({ appId: 'help', title: '操作说明', w: 760, h: 600 });
    this.win = w;
    const body = el('div', 'app-body');
    const scroll = el('div', 'help-body');
    scroll.dataset.testid = 'help-body';
    let md = '';
    try { md = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'docs', '操作说明.md'), 'utf8'); }
    catch (e) { md = '# 操作说明\n\n文档缺失：docs/操作说明.md'; }
    scroll.innerHTML = mdToHtml(md);
    body.appendChild(scroll);
    w.contentEl.appendChild(body);
    w.onClose = () => { this.win = null; };
  }
}

module.exports = { HelpApp, mdToHtml };
