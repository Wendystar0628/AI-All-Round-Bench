// 界面公用的小工具
import { ENEMIES } from './data.js';
import { thumbs } from './thumbs.js';
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const el = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
export const setT = (e, v) => { v = String(v); if (e && e._t !== v) { e._t = v; e.textContent = v; } };
export const setH = (e, v) => { if (e && e._h !== v) { e._h = v; e.innerHTML = v; return true; } return false; };
export const cls = (e, c, on) => { if (e) e.classList.toggle(c, !!on); };
export const css = (e, k, v) => { if (e && e['_' + k] !== v) { e['_' + k] = v; e.style[k] = v; } };
export const img = k => `<img src="${thumbs[k] || ''}" alt="" draggable="false">`;
export const badge = (k, kind = 'g') => `<i class="badge ${kind}${k}" style="font-style:normal">${k}</i>`;
export const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const foeName = t => ENEMIES[t].name;
export const costHtml = c => [c.compute ? `<span class="res-c">${c.compute} 算力</span>` : '', c.intel ? `<span class="res-i">${c.intel} 情报</span>` : ''].filter(Boolean).join(' · ');
