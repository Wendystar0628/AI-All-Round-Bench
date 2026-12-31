// 十题的入口图，透明底。只在 page.js 里用，构建时由 Vite 换成带指纹的地址。
//   taskImage(task)    <img class="task-image">，大小由外层定，图按原比例缩放
// game 的棋盘伸出右边和下边，arena 的地图伸出右边和下边，electronics 的线缆伸出左右两边，摆放时把这几边贴住外框。
import { html } from '../core/index.js';

const SIZE = { robot: [581, 684], nphard: [777, 1080], planning: [1080, 795], spatial: [476, 473], mechanical: [1080, 776], electronics: [1080, 493], systems: [973, 1080], game: [1080, 652], arena: [1005, 577], math: [1080, 945] };

export function taskImage(task, { lazy = true } = {}) {
  const [w, h] = SIZE[task.slug];
  return html`<img class="task-image" src="/src/assets/tasks/${task.slug}.webp" width="${w}" height="${h}" alt=""${lazy && html` loading="lazy"`} decoding="async">`;
}
