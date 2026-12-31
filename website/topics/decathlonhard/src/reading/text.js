// content/ 里的文字：填占位、转链接。
//   rich('汇率 {usdCny}，见 [来源]({sourceUrl})', facts(data))    → HTML，站外链接新窗口打开
//   facts(data)    时限、汇率和额度数据的来源、日期，测试说明和总榜的口径说明共用
import { fmtDate, html, pick } from '../core/index.js';

export function facts(data) {
  const minutes = data.tasks.map((x) => x.minutes);
  const s = data.costSource ?? {};
  return { minMinutes: Math.min(...minutes), maxMinutes: Math.max(...minutes), usdCny: s.usd_cny, sourceName: pick({ zh: s.name, en: s.name_en }), sourceUrl: s.url, fetched: fmtDate(s.fetched) };
}

export function rich(text, vars = {}) {
  const full = String(text ?? '').replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
  return html`${full.split(/(\[[^\]]+\]\([^)]+\))/).map((part) => {
    const [, name, url] = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/) ?? [];
    return url ? html`<a class="link" href="${url}"${/^https?:/.test(url) && html` target="_blank" rel="noopener"`}>${name}</a>` : part;
  })}`;
}
