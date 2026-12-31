// 十题成绩：十根横条共用一条 0–100 的横轴，条后面写得分。条是一种颜色的平面条，不加花纹和装饰
import { attrs, fmtScore, fmtTotal, html, links, modelName, pick, t } from '../../core/index.js';
import { modelSelect, stateTag, taskImage } from '../../ui/index.js';

export const who = (data, id) => html`<a class="who-name" href="${links.model(id)}" data-relay>${modelName(data.model(id))}</a><span class="who-rank">${t('common.rank.nth', { n: data.score(id).rank })}</span>`;

export function strips(data, id) {
  return html`<div class="strips" data-strips data-grow data-id="${id}">
  <div class="strips-body">
    <div class="axis" aria-hidden="true">${[0, 20, 40, 60, 80, 100].map((v) => html`<i style="--x:${v}"><b>${v}</b></i>`)}</div>
    <ol>${data.tasks.map((x) => {
      const r = data.result(id, x.key);
      return html`<li class="strip is-${x.slug}" data-key="${x.key}" style="--v:${r.score ?? 0}">
        <a class="strip-name" href="${links.task(x)}">${taskImage(x)}<b data-relay>${pick(x.area)}</b><span>${pick(x.title)}</span></a>
        <div class="lane"><i></i><span class="end"><b class="num">${fmtScore(r.score)}</b><span class="strip-state"${attrs({ hidden: !r.state })}>${stateTag(r)}</span></span></div>
      </li>`;
    })}</ol>
  </div>
  <aside class="now"><div class="who">${who(data, id)}</div><p class="who-total" style="--v:${data.score(id).total}"><b class="num">${fmtTotal(data.score(id).total)}</b><span>${t('common.scale.total')}</span></p><a class="link who-more" href="${links.model(id)}">${t('home.detail')}</a>${data.order.length > 1 && modelSelect(data, id, { className: 'who-pick', face: t('common.model.pick') })}</aside>
</div>`;
}
