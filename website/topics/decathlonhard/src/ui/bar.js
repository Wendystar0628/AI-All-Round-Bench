// 分数横条：0 到 100 一把尺，一种颜色，条端干净。榜单每行一根。
//   scoreBar(39.2)                 外层写 data-grow，第一次进入视口时从 0 长起。改分时改这个元素的 --v，条会自己滑过去
//   粗细写 --bar-h，空位颜色写 --bar-empty（写 transparent 就只有条，配合表头的刻度线用）
//   当前是哪个型号由整行的底色表示，条不换颜色
import { html } from '../core/index.js';

export const scoreBar = (value) => html`<span class="bar" style="--v:${value ?? 0}" aria-hidden="true"><i></i></span>`;
