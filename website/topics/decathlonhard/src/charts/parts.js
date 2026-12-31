// 分项得分：一行一个型号，整条宽 100 分，按计分项切成格，格宽是分值，填充是得分。见 docs/tasks.md「本题排名」。
//
//   partsChart(data, task, { ids, focus, limit })    → HTML。ids 是行序，默认本题名次；limit 是先显示几行；没有计分项的题输出空
//   const p = wireParts(el, data, task)
//     p.setOrder(ids)     行滑到新位置，和排名表同步
//     p.limit(n)          只显示前 n 行，null 全部显示
// 窄屏改成一次看一个型号，逐项一行，由选择器切换，选择器按本题名次排。
import { attrs, fmtScore, html, modelLabel, modelName, pick, t } from '../core/index.js';
import { flip } from '../motion.js';
import { select } from '../ui/select.js';
import { stateTag } from '../ui/tag.js';

const WIDTHS = [860, 340]; // 估算表头文字会不会相撞时，假定的条宽：桌面、平板
const numbered = (i) => /^\d+$/.test(i.key);
const pts = (v) => String(+Number(v).toFixed(2));

/** 表头：格子窄、放不下名字的，抬到右边被它盖住的名字之上，用一根短线引到格上，名字之间、名字和短线都不相撞 */
function heads(items, width) {
  const sum = items.reduce((a, i) => a + i.max, 0);
  let x = 0;
  const all = items.map((i) => {
    const text = numbered(i) ? i.key : pick(i.name);
    const w = [...`${text} ${pts(i.max)}`].reduce((a, c) => a + (c > '\u2e7f' ? 14 : 7.6), 12);
    const h = { i, x: (x / sum) * 100, w, text };
    x += i.max;
    return h;
  });
  all.reduceRight((right, h) => {
    const under = right.filter((o) => ((o.x - h.x) / 100) * width < h.w);
    h.level = numbered(h.i) ? 0 : Math.max(0, ...under.map((o) => o.level + 1));
    return [h, ...right];
  }, []);
  return { all, levels: Math.max(...all.map((h) => h.level)) + 1 };
}

const cells = (task, r) => task.items.map((i) => {
  const v = r.items?.[i.key] ?? 0;
  const name = pick(i.name);
  return html`<span class="pt-cell" style="flex-grow:${i.max};--v:${(v / i.max) * 100}" data-tip="${name}　${fmtScore(v)} / ${pts(i.max)}"><i></i></span>`;
});

const list = (task, r) => task.items.map((i) => {
  const v = r.items?.[i.key] ?? 0;
  return html`<li><span class="pt-name">${pick(i.name)}</span><span class="pt-cell" style="--v:${(v / i.max) * 100}"><i></i></span><span class="pt-score"><b class="num">${fmtScore(v)}</b> / ${pts(i.max)}</span></li>`;
});

export function partsChart(data, task, { ids = data.ranking(task.key), focus, limit = null } = {}) {
  if (!task.items?.length || !ids.length) return html``;
  const [{ all, levels }, slim] = WIDTHS.map((w) => heads(task.items, w));
  const plain = task.items.every(numbered);
  return html`<section class="pt" data-grow>
  <div class="pt-wide">
    <div class="pt-row pt-head"><span></span><div class="pt-heads" style="--levels:${levels};--levels-slim:${slim.levels}">${all.map((h, i) => html`<span class="pt-label${plain && ' is-number'}" style="--x:${h.x};--level:${h.level};--level-slim:${slim.all[i].level};--w:${(h.i.max / task.items.reduce((a, i) => a + i.max, 0)) * 100}">${h.text}${!plain && html` <b class="num">${pts(h.i.max)}</b>`}</span>`)}</div><span></span></div>
    <div class="pt-rows">${ids.map((id, i) => {
      const r = data.result(id, task.key);
      return html`<div class="pt-row${id === focus && ' is-current'}" data-id="${id}"${attrs({ hidden: limit != null && i >= limit })}>${modelName(data.model(id))}<div class="pt-bar">${cells(task, r)}${stateTag(r)}</div><b class="pt-total num">${fmtScore(r.score)}</b></div>`;
    })}</div>
  </div>
  <div class="pt-phone">${select(ids.map((id) => ({ value: id, text: `${data.result(id, task.key).rank ?? '–'}　${modelLabel(data.model(id))}` })), focus ?? ids[0], { label: t('common.model.pick') })}<ul${plain && html` class="is-plain"`}>${list(task, data.result(focus ?? ids[0], task.key))}</ul></div>
</section>`;
}

export function wireParts(el, data, task) {
  const box = el.querySelector('.pt-rows');
  const rows = new Map([...box.children].map((r) => [r.dataset.id, r]));
  const pickOne = el.querySelector('.pt-phone select');
  pickOne.addEventListener('change', () => (el.querySelector('.pt-phone ul').innerHTML = String(html`${list(task, data.result(pickOne.value, task.key))}`)));
  let max = null;
  const cut = () => [...box.children].forEach((r, i) => (r.hidden = max != null && i >= max));
  return {
    el,
    setOrder: (ids) => flip(rows.values(), () => (box.append(...ids.map((id) => rows.get(id)).filter(Boolean)), cut())),
    limit(n) {
      max = n;
      cut();
    },
  };
}
