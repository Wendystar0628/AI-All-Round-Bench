// 数字的写法。没有数据的一律写「数据暂缺」，不写横线和 0。
import { t } from './i18n.js';
import { lang } from './env.js';

const none = () => t('common.none');
const fixed = (v, d) => Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const or = (v, f) => (v == null || !Number.isFinite(+v) ? none() : f(+v));

/** 总分，一位小数：39.2 */
export const fmtTotal = (v) => or(v, (x) => x.toFixed(1));
/** 本题得分，两位小数：29.87 */
export const fmtScore = (v) => or(v, (x) => x.toFixed(2));
/** 十题用时：18.4 小时 / 18.4 h */
export const fmtHours = (v) => or(v, (x) => t('common.unit.hours', { n: x.toFixed(1) }));
/** 单题用时，取整：87 分钟 / 87 min；不到 1 分钟写「<1 分钟」 */
export const fmtMinutes = (v) => or(v, (x) => t('common.unit.minutes', { n: x > 0 && x < 1 ? '<1' : Math.round(x) }));
/** 金额：¥1,234.5，含估算的后面加 * */
export const fmtCNY = (v, estimated) => or(v, (x) => `¥${fixed(x, 1)}${estimated ? '*' : ''}`);
/** 1 -> 「1」，比例一类：12.5% */
export const fmtPct = (v, d = 1) => or(v, (x) => `${x.toFixed(d).replace(/\.0+$/, '')}%`);

/** 3.42 亿、8,120 万 / 342M、1.20B */
export const fmtTokens = (v) =>
  or(v, (x) => {
    if (lang === 'en') return x >= 1e9 ? `${(x / 1e9).toFixed(2)}B` : `${fixed(x / 1e6, x < 1e7 ? 1 : 0)}M`;
    return x >= 1e8 ? `${(x / 1e8).toFixed(2)} 亿` : `${fixed(x / 1e4, 0)} 万`;
  });

/** 2026-12-30 -> 2026.12.30 */
export const fmtDate = (iso) => (iso ? String(iso).slice(0, 10).replaceAll('-', '.') : '');

/** 全部题的时限范围：60–180 */
export function minuteRange(tasks) {
  const m = tasks.map((x) => x.minutes).filter(Number.isFinite);
  return m.length ? [...new Set([Math.min(...m), Math.max(...m)])].join('–') : '';
}
