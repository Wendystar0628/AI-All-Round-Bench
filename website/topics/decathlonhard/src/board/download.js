// 下载数据：CSV 按当前筛选和排序，带 BOM，Excel 直接能开；JSON 是三份数据合成一份。
import { links, pick, t } from '../core/index.js';
import { getWeights, standing } from './state.js';

export function save(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const fileName = (data, ext) => `ai-decathlon-hard-${data.updated || 'scores'}.${ext}`;
const cell = (v) => (/[",\n]/.test(String(v ?? '')) ? `"${String(v).replaceAll('"', '""')}"` : String(v ?? ''));

export function saveCSV(data, ids) {
  const now = standing(data);
  const h = (k) => t(`common.board.csvHead.${k}`);
  const custom = getWeights();
  const head = [t('common.board.rank'), t('common.board.model'), h('effort'), h('vendor'), t('common.board.total'), ...(custom ? [h('custom')] : []), h('plan'), h('api'), h('tokens'), ...data.tasks.map((x) => pick(x.area))];
  const rows = ids.map((id) => {
    const m = data.model(id);
    const c = data.cost(id);
    return [now.of(id).rank, m.name, m.effort, m.vendor, data.score(id).total, ...(custom ? [now.of(id).total.toFixed(1)] : []), c.cny, c.api_cny, c.tokens, ...data.tasks.map((x) => data.result(id, x.key).score)];
  });
  save(new Blob([`\uFEFF${[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' }), fileName(data, 'csv'));
}

export async function saveJSON(data) {
  const [models, tasks, scores] = await Promise.all(['models', 'tasks', 'scores'].map((n) => fetch(links.data(n)).then((r) => r.json())));
  save(new Blob([JSON.stringify({ models, tasks, ...scores }, null, 2)], { type: 'application/json' }), fileName(data, 'json'));
}
