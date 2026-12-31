// 型号页，见 docs/models.md。id 是型号 id，没有上榜型号时是空的。换型号时只重画 view.js 里的几段
import { attrs, fmtTotal, html, links, modelLabel, t } from '../../core/index.js';
import { backdrop, heading, pageHead } from '../../ui/index.js';
import { cells, rods } from './ground.js';
import { side } from './side.js';
import { SORTS, actions, chart, detail, identity, isEstimated, mosaic, podium, quota, strip } from './view.js';

export const head = ({ data, id }) => {
  const m = data.model(id);
  if (!m) return {};
  const { total, rank } = data.score(id);
  return { title: modelLabel(m), description: t('models.description', { name: modelLabel(m), total: fmtTotal(total), rank }) };
};

export default ({ data, id }) => {
  if (!data.model(id)) return html`${pageHead({ title: t('common.nav.models') })}<p class="section empty">${t('common.scale.none')}</p>`;
  return html`
${backdrop({ tone: 'fade', height: '350px', layers: rods() })}
${backdrop({ tone: 'sky', height: '760px', className: 'mp-end', layers: cells() })}
<div class="mp">
  ${side(data, id)}
  <div class="mp-main">
    <div class="mp-hero"><div class="mp-hero-text">${identity(data, id)}${actions(data, id)}</div>${podium(data, id)}</div>
    ${strip(data, id)}
    <section class="mp-tasks">
      <div class="mp-bar">${heading(t('models.tasks.title'))}<div class="seg" role="group" aria-label="${t('models.tasks.sort')}">${Object.keys(SORTS).map((k) => html`<button type="button" data-order="${k}" aria-pressed="${k === 'order' ? 'true' : 'false'}">${t(`models.tasks.${k}`)}</button>`)}</div><button type="button" class="btn is-small" data-save="image">${t('models.save')}</button></div>
      ${chart(data, id)}
      <div class="mp-details">${data.tasks.map((x) => detail(data, id, x))}</div>
    </section>
    <section class="mp-cost">
      <div class="mp-bar">${heading(t('models.cost.title'))}<a class="link" href="${links.about('cost')}">${t('models.cost.basis')}</a><span class="note" data-estimated${attrs({ hidden: !isEstimated(data, id) })}>${t('models.cost.estimated')}</span></div>
      <div class="mp-cost-in">
        <div class="mp-cost-plan"><h3>${t('common.cost.plan')}</h3><div data-quota>${quota(data.cost(id))}</div></div>
        <div class="mp-cost-api"><h3>${t('common.cost.api')}<span>${t('models.cost.share')}</span></h3>${mosaic(data, id)}</div>
      </div>
    </section>
  </div>
</div>`;
};
