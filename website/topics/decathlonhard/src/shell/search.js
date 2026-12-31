// 站内搜索（/ 或 Ctrl K）：型号、题目、测试说明的章节。认中英文名、简称、别名、全拼和拼音首字母，不分大小写和空格。
// 上下键选，回车打开，Esc 关闭。没输入时列出最近搜过的。
import { html, isTyping, lang, links, local, node, pick, t, fmtTotal, vendorIcon } from '../core/index.js';

const GROUPS = ['model', 'task', 'section'];
const PER_GROUP = 5;

let data;
let dialog;
let input;
let list;
let index;
let active = -1;
let open = null;

// 去掉空格和连接符再比，map 记住每个字在原文里的位置，用来标出命中的字
function norm(text) {
  const map = [];
  let out = '';
  [...String(text ?? '')].forEach((c, i) => {
    if (/[\s·_\-–—/、，]/.test(c)) return;
    out += c.toLowerCase();
    map.push(i);
  });
  return { text: out, map };
}
const flat = (list) => (list ?? []).map((s) => norm(s).text).filter(Boolean);

function build(items) {
  return items.filter((x) => GROUPS.includes(x.type)).map((x, i) => {
    const model = x.type === 'model' ? data.model(x.id) : null;
    const name = lang === 'en' ? x.en || x.name : x.name;
    return { ...x, model, name, order: model ? data.order.indexOf(x.id) : i, shown: norm(name), names: [x.name, x.en, x.short].filter(Boolean).map(norm), terms: flat(x.terms), py: flat(x.py), pyi: flat(x.pyi) };
  }).filter((x) => x.type !== 'model' || x.model);
}

// 分数越高越靠前；hit 是显示名里命中的那一段
function match(x, q) {
  const at = x.shown.text.indexOf(q);
  let hit = at < 0 ? null : [x.shown.map[at], x.shown.map[at + q.length - 1] + 1];
  let s = 0;
  const take = (v) => (s = Math.max(s, v));
  for (const n of x.names) if (n.text.includes(q)) take(n.text === q ? 100 : n.text.startsWith(q) ? 80 : 50);
  for (const w of x.terms) if (w.includes(q)) take(w.startsWith(q) ? 70 : 40);
  for (const p of x.py) if (p.includes(q)) take(p.startsWith(q) ? 65 : 35);
  for (const p of x.pyi) {
    const i = p.indexOf(q);
    if (i < 0) continue;
    take(i ? 30 : 60);
    if (!hit && p.length === x.shown.map.length) hit = [x.shown.map[i], x.shown.map[i + q.length - 1] + 1];
  }
  return { x, s, hit };
}

const url = (x) => (x.type === 'model' ? links.model(x.id) : x.type === 'task' ? links.task(data.task(x.id)) : links.about(x.id));
const marked = (text, hit) => {
  const c = [...text];
  return hit ? html`${c.slice(0, hit[0]).join('')}<mark>${c.slice(...hit).join('')}</mark>${c.slice(hit[1]).join('')}` : html`${text}`;
};

function row({ x, hit }, i) {
  const sub = x.type === 'model' ? t('common.search.modelLine', { rank: data.score(x.id).rank, total: fmtTotal(data.score(x.id).total) }) : x.type === 'task' ? pick(data.task(x.id)?.title) : t('common.nav.about');
  return html`<a class="found" role="option" id="found-${i}" href="${url(x)}" tabindex="-1" aria-selected="false">${x.model && vendorIcon(x.model)}<span class="found-name" data-relay>${marked(x.name, hit)}${x.model?.effort && html` <span class="model-effort">(${x.model.effort})</span>`}</span><span class="found-sub">${sub}</span></a>`;
}

function render() {
  const q = norm(input.value).text;
  let i = 0;
  let body;
  if (!q) {
    const recent = local.get('recent', []);
    body = recent.length > 0 && html`<p class="found-head">${t('common.search.recent')}</p><p class="found-recent">${recent.map((r) => html`<button type="button" class="chip" data-q="${r}">${r}</button>`)}</p>`;
  } else {
    const hits = index.map((x) => match(x, q)).filter((r) => r.s).sort((a, b) => b.s - a.s || a.x.order - b.x.order);
    body = hits.length
      ? GROUPS.map((g) => {
          const all = hits.filter((r) => r.x.type === g);
          const more = all.length > PER_GROUP && open !== g;
          return all.length > 0 && html`<p class="found-head">${t(`common.search.${g}`)}${more && html`<button type="button" class="link" data-more="${g}">${t('common.search.all', { n: all.length })}</button>`}</p>${(more ? all.slice(0, PER_GROUP) : all).map((r) => row(r, i++))}`;
        })
      : html`<p class="found-none">${t('common.search.none')}</p>`;
  }
  list.innerHTML = String(html`${body}`);
  select(i ? 0 : -1);
}

function select(i) {
  const rows = [...list.querySelectorAll('.found')];
  active = rows.length ? (i + rows.length) % rows.length : -1;
  rows.forEach((r, k) => r.setAttribute('aria-selected', String(k === active)));
  if (active >= 0) {
    input.setAttribute('aria-activedescendant', rows[active].id);
    rows[active].scrollIntoView({ block: 'nearest' });
  } else input.removeAttribute('aria-activedescendant');
}

async function show() {
  if (!dialog) {
    dialog = document.body.appendChild(node(html`<dialog class="search" aria-label="${t('common.search.button')}"><form method="dialog"><input type="search" role="combobox" autocomplete="off" spellcheck="false" aria-expanded="true" aria-controls="found" aria-autocomplete="list" placeholder="${t('common.search.placeholder')}" aria-label="${t('common.search.placeholder')}"><button class="search-close" value="x" aria-label="${t('common.search.close')}">Esc</button></form><div class="found-list" id="found" role="listbox"></div></dialog>`));
    input = dialog.querySelector('input');
    list = dialog.querySelector('.found-list');
    input.addEventListener('input', () => ((open = null), render()));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        select(active + (e.key === 'ArrowDown' ? 1 : -1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        list.querySelectorAll('.found')[active]?.click();
      }
    });
    list.addEventListener('pointermove', (e) => {
      const i = [...list.querySelectorAll('.found')].indexOf(e.target.closest('.found'));
      if (i >= 0 && i !== active) select(i);
    });
    list.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b?.dataset.q) input.value = b.dataset.q;
      if (b?.dataset.more) open = b.dataset.more;
      if (b) return render(), input.focus();
      if (!e.target.closest('.found')) return;
      const q = input.value.trim();
      local.set('recent', [q, ...local.get('recent', []).filter((x) => x !== q)].slice(0, 5));
      dialog.close();
    });
    dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
  }
  index ??= build((await fetch(links.data('search')).then((r) => r.json())).items);
  if (!dialog.open) dialog.showModal();
  input.value = '';
  render();
  input.focus();
}

export function wireSearch(d) {
  data = d;
  document.querySelector('[data-shell="search"]')?.addEventListener('click', show);
  addEventListener('keydown', (e) => {
    const k = (e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey);
    if (!k && !(e.key === '/' && !isTyping())) return;
    e.preventDefault();
    show();
  });
}
