// 工具条和看板上的小图形，线宽一致，竖粗横细。
import { html, raw } from '../core/index.js';

const draw = (body) => html`<svg class="bi" viewBox="0 0 20 20" aria-hidden="true">${raw(body)}</svg>`;
export const icon = {
  filter: draw('<path d="M2.5 4H17.5L12 10.6V16.8L8 14.6V10.6Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>'),
  compare: draw('<path d="M3 5.2H16M3 10H11M3 14.8H13.6" stroke="currentColor" stroke-width="2.6"/>'),
  weights: draw('<path d="M5 3V17M10 3V17M15 3V17" stroke="currentColor" stroke-width="1.2"/><path d="M2.6 6.2H7.4M7.6 12.6H12.4M12.6 8.4H17.4" stroke="currentColor" stroke-width="3.2"/>'),
  download: draw('<path d="M10 3V12M6 8.6L10 12.6L14 8.6M3.5 16.5H16.5" fill="none" stroke="currentColor" stroke-width="1.6"/>'),
  image: draw('<path d="M2.8 4H17.2V16H2.8Z" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M3.4 14.6L8 9.4L11 12.6L13.2 10.6L16.8 14.4" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="13" cy="7.4" r="1.3" fill="currentColor"/>'),
  close: draw('<path d="M4 4L16 16M16 4L4 16" stroke="currentColor" stroke-width="1.6"/>'),
  next: draw('<path d="M7.5 4L13.5 10L7.5 16" fill="none" stroke="currentColor" stroke-width="1.6"/>'),
  prev: draw('<path d="M12.5 4L6.5 10L12.5 16" fill="none" stroke="currentColor" stroke-width="1.6"/>'),
};
