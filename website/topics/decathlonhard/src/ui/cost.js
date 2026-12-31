// 开销口径：订阅折算 plan（默认）、API 换算 api。口径写在 <html data-cost="api"> 和网址参数 cost=api 上。
//
//   costSwitch()               口径开关和它的一句说明，点击全站统一接好
//   costValue(cost)            金额，两种口径都写进 HTML，按当前口径显示其中一个。没有数据写「数据暂缺」
//   costAmount(cost, basis)    数值，没有时是 null，排序和画图用
//   getBasis()                 'plan' | 'api'        setBasis('api')        onBasis((basis) => …) 切换后调用
import { fmtCNY, html, pick, setParams, t } from '../core/index.js';

export const BASES = ['plan', 'api'];

export const getBasis = () => (document.documentElement.dataset.cost === 'api' ? 'api' : 'plan');
export const costAmount = (cost, basis) => cost?.[basis === 'api' ? 'api_cny' : 'cny'] ?? null;
export const costValue = (cost) =>
  html`${BASES.map((b) => {
    const v = costAmount(cost, b);
    return html`<span class="num${v == null && ' is-none'}" data-basis="${b}">${fmtCNY(v, cost?.estimated)}</span>`;
  })}`;

export const costSwitch = () => html`<div class="cost-switch">
  <div class="seg" role="group" aria-label="${t('common.cost.label')}">${BASES.map((b) => html`<button type="button" data-cost="${b}" aria-pressed="${b === 'plan' ? 'true' : 'false'}">${t(`common.cost.${b}`)}</button>`)}</div>
  <p class="cost-note">${BASES.map((b) => html`<span data-basis="${b}">${t(`common.cost.${b}Note`)}</span>`)}</p>
</div>`;

/** 套餐：Google AI Ultra 20×（$199.99/月） */
export function planText(plan) {
  if (!plan) return '';
  const price = plan.price != null && t(`common.cost.per.${plan.period ?? 'month'}`, { price: `${plan.currency === 'CNY' ? '¥' : '$'}${plan.price}` });
  const name = pick({ zh: plan.name, en: plan.name_en });
  return price ? t('common.cost.planText', { name, price }) : name;
}

export const onBasis = (fn) => addEventListener('hard:basis', (e) => fn(e.detail));

function paint() {
  for (const b of document.querySelectorAll('button[data-cost]')) b.setAttribute('aria-pressed', String(b.dataset.cost === getBasis()));
}

export function setBasis(basis) {
  if (basis === getBasis()) return;
  if (basis === 'api') document.documentElement.dataset.cost = 'api';
  else delete document.documentElement.dataset.cost;
  setParams({ cost: basis === 'api' ? 'api' : null });
  paint();
  dispatchEvent(new CustomEvent('hard:basis', { detail: getBasis() }));
}

export function wireCost() {
  paint();
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cost]');
    if (b) setBasis(b.dataset.cost);
  });
}
