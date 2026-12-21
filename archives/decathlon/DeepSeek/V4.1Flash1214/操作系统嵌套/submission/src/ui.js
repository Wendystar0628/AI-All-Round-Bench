// UI primitives, inline iconography and formatting helpers.

let seq = 0;
export function uid(prefix = 'id') { return `${prefix}-${++seq}-${Math.random().toString(36).slice(2, 6)}`; }

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'testid') el.setAttribute('data-testid', v);
    else if (k === 'dataset') { for (const [dk, dv] of Object.entries(v)) if (dv !== undefined && dv !== null) el.dataset[dk] = String(dv); }
    else if (k === 'style') { if (typeof v === 'string') el.style.cssText = v; else Object.assign(el.style, v); }
    else if (k === 'attrs') { for (const [ak, av] of Object.entries(v)) if (av !== undefined && av !== null) el.setAttribute(ak, String(av)); }
    else if (k === 'on' && typeof v === 'object') { for (const [ek, ev] of Object.entries(v)) el.addEventListener(ek, ev); }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else if (k === 'selected') el.selected = !!v;
    else if (k === 'disabled') el.disabled = !!v;
    else if (k === 'readonly') el.readOnly = !!v;
    else if (k === 'tabindex') el.tabIndex = v;
    else if (k === 'role') el.setAttribute('role', v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === undefined || c === null || c === false) continue;
    if (typeof c === 'string' || typeof c === 'number') el.appendChild(document.createTextNode(String(c)));
    else el.appendChild(c);
  }
  return el;
}
export function clear(el) { while (el && el.firstChild) el.removeChild(el.firstChild); return el; }
export function elFromHTML(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

const ICONS = {
  files: '<path d="M3.2 7.2a2 2 0 0 1 2-2h4.1l2 2.1h7.5a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13.6a2 2 0 0 1-2-2z" fill="currentColor" opacity=".2"/><path d="M3.2 7.2a2 2 0 0 1 2-2h4.1l2 2.1h7.5a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13.6a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M3.4 9.4h17.2" stroke="currentColor" stroke-width="1.6"/>',
  spreadsheet: '<rect x="3.5" y="3.5" width="17" height="17" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 9h17M3.5 14.8h17M9.2 3.8v16.4M15 3.8v16.4" stroke="currentColor" stroke-width="1.5" opacity=".85"/><rect x="9.6" y="9.4" width="5" height="5" rx=".8" fill="currentColor" opacity=".32"/>',
  widgets: '<rect x="3.5" y="3.5" width="7" height="7" rx="2" fill="currentColor" opacity=".3"/><rect x="13.5" y="3.5" width="7" height="7" rx="2" fill="currentColor" opacity=".75"/><rect x="3.5" y="13.5" width="7" height="7" rx="2" fill="currentColor" opacity=".75"/><rect x="13.5" y="13.5" width="7" height="7" rx="2" fill="currentColor" opacity=".3"/>',
  editor: '<path d="M6 3.5h8l4 4v13H6z" fill="currentColor" opacity=".16"/><path d="M6 3.5h8l4 4v13H6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M14 3.8V8h4M9 12l-2 2 2 2M12.5 11l2 2-2 2M15 12l2 2-2 2" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  browser: '<circle cx="12" cy="12" r="8.6" fill="currentColor" opacity=".15"/><circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.6 9.5h16.8M3.6 14.5h16.8M12 3.4c-2.6 2.4-3.8 5.3-3.8 8.6s1.2 6.2 3.8 8.6c2.6-2.4 3.8-5.3 3.8-8.6S14.6 5.8 12 3.4z" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  tasks: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.2" fill="currentColor" opacity=".22"/><rect x="6.5" y="6.5" width="11" height="11" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9.5 3v3.2M14.5 3v3.2M9.5 17.8V21M14.5 17.8V21M3 9.5h3.2M3 14.5h3.2M17.8 9.5H21M17.8 14.5H21" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M9 13h2l1.2-2.6 1.6 4 1-1.4h1.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  settings: '<circle cx="12" cy="12" r="3.2" fill="currentColor" opacity=".3"/><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  player: '<path d="M3 10.5c1.5-2.3 4-3.4 7-3.4h4.2c2.2 0 3.6.9 4.7 2.5l1.8 2.6-2.2 2.8h-4.2l-2.1 1.8H8.4l-1.8-2H3.8z" fill="currentColor" opacity=".25"/><path d="M4 10.2c1.4-2 3.6-3.1 6.2-3.1h4.2c2 0 3.4.8 4.4 2.3l1.8 2.6-2.2 2.8h-4.1l-2.1 1.8H8.5l-1.8-2H4.6z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M4.5 8.2L17 5.4M10.5 18.5v1.7M15 18.5v1.7M5 13.6h16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="15.5" cy="10.4" r="1.7" fill="currentColor" opacity=".8"/>',
  charts: '<path d="M4 20V4M4 20h16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="7" y="12" width="3" height="5.5" rx="1" fill="currentColor" opacity=".75"/><rect x="11.5" y="8" width="3" height="9.5" rx="1" fill="currentColor" opacity=".5"/><rect x="16" y="10" width="3" height="7.5" rx="1" fill="currentColor" opacity=".75"/><path d="M6.5 8.5l4-3 3.5 2 4-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  projection: '<rect x="3" y="4.5" width="18" height="12.5" rx="2.3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.5 20h7M12 17v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M7.5 8.2a6 6 0 0 1 9 0M9.4 10.4a3.5 3.5 0 0 1 5.2 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="12.6" r="1.2" fill="currentColor"/>',
  manual: '<path d="M4 5.2c2.7-.9 5.4-.7 8 .7v14c-2.6-1.3-5.3-1.6-8-.7z" fill="currentColor" opacity=".2"/><path d="M20 5.2c-2.7-.9-5.4-.7-8 .7v14c2.6-1.3 5.3-1.6 8-.7z" fill="currentColor" opacity=".12"/><path d="M4 5.2c2.7-.9 5.4-.7 8 .7 2.6-1.4 5.3-1.6 8-.7v14c-2.7-.9-5.4-.6-8 .7-2.6-1.3-5.3-1.6-8-.7zM12 5.9v13.7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M6.5 9c1.3-.2 2.4 0 3.5.5M6.5 12.2c1.3-.2 2.4 0 3.5.5M14 9.5c1.1-.5 2.2-.7 3.5-.5M14 12.7c1.1-.5 2.2-.7 3.5-.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  system: '<path d="M12 3.2l8 4.3-8 4.3-8-4.3z" fill="currentColor" opacity=".3"/><path d="M4 12l8 4.3 8-4.3M4 16.4l8 4.3 8-4.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>',
  folder: '<path d="M3 7.2a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="currentColor" opacity=".23"/><path d="M3 7.2a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  file: '<path d="M6 3.5h7.5l4.5 4.5v12.5H6z" fill="currentColor" opacity=".16"/><path d="M6 3.5h7.5l4.5 4.5v12.5H6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M13.5 3.8V8H18M9 12h6M9 15.5h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/>',
  sheet: '<rect x="4" y="3.5" width="16" height="17" rx="2.3" fill="currentColor" opacity=".16"/><rect x="4" y="3.5" width="16" height="17" rx="2.3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 9h16M4 14.5h16M9.4 3.8v16.4M14.6 3.8v16.4" stroke="currentColor" stroke-width="1.5"/>',
  scene: '<path d="M12 3l8 4.6v8.8L12 21l-8-4.6V7.6z" fill="currentColor" opacity=".18"/><path d="M12 3l8 4.6v8.8L12 21l-8-4.6V7.6zM4.2 7.7L12 12.2l7.8-4.5M12 12.2V21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  program: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="currentColor" opacity=".14"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.2 9l-2.4 3 2.4 3M12.5 8.2l-2.4 7.6M15.2 9l2.4 3-2.4 3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  kernel: '<path d="M12 2.8l7.5 3.5v6.2c0 4.2-2.8 7-7.5 8.7-4.7-1.7-7.5-4.5-7.5-8.7V6.3z" fill="currentColor" opacity=".18"/><path d="M12 2.8l7.5 3.5v6.2c0 4.2-2.8 7-7.5 8.7-4.7-1.7-7.5-4.5-7.5-8.7V6.3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9.5 11.5l-2 2 2 2M14.5 11.5l2 2-2 2M13 10l-2 7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  rehearsal: '<circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10 8.3l5.4 3.7-5.4 3.7z" fill="currentColor"/><path d="M12 3.4v2M12 18.6v2M3.4 12h2M18.6 12h2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  snapshot: '<rect x="3.5" y="6" width="17" height="13" rx="2.6" fill="currentColor" opacity=".14"/><rect x="3.5" y="6" width="17" height="13" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12.5" r="3.4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 6l1.2-2h5.6L16 6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  trash: '<path d="M4.5 7h15M9.2 7V4.5h5.6V7M6.4 7l.8 12.4h9.6L17.6 7M10 10.5v5.5M14 10.5v5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  text: '<path d="M6 4h12M8 4v16M16 4v16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M6 8h12M6 12h8M6 16h10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".7"/>',
  plus: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  minus: '<path d="M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  close: '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  maximize: '<rect x="5.5" y="5.5" width="13" height="13" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  restore: '<rect x="4.5" y="7.5" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8 7.5V5.8A1.3 1.3 0 0 1 9.3 4.5h8.4a1.3 1.3 0 0 1 1.3 1.3v8.4a1.3 1.3 0 0 1-1.3 1.3h-1.8" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  minimize: '<path d="M5 17h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  chevron: '<path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  'chevron-right': '<path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  'chevron-left': '<path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  'chevron-up': '<path d="M7 14l5-5 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  'arrow-up': '<path d="M12 19V5M6.5 10.5L12 5l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  'arrow-down': '<path d="M12 5v14M6.5 13.5L12 19l5.5-5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  play: '<path d="M8 5.2l11 6.8-11 6.8z" fill="currentColor"/>',
  pause: '<path d="M7.5 5h3.2v14H7.5zM13.3 5h3.2v14h-3.2z" fill="currentColor"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.6" fill="currentColor"/>',
  step: '<path d="M6 5.2l9 6.8-9 6.8z" fill="currentColor"/><path d="M17 5v14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  loop: '<path d="M4 12a7.5 7.5 0 0 1 12.8-5.3L19 9M20 12a7.5 7.5 0 0 1-12.8 5.3L5 15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M19 4.5V9h-4.5M5 19.5V15h4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  camera: '<path d="M4 8.2h3l1.4-2.2h7.2L17 8.2h3a1.5 1.5 0 0 1 1.5 1.5v8a1.7 1.7 0 0 1-1.7 1.7H4.2A1.7 1.7 0 0 1 2.5 17.7v-8A1.5 1.5 0 0 1 4 8.2z" fill="currentColor" opacity=".16"/><path d="M4 8.2h3l1.4-2.2h7.2L17 8.2h3a1.5 1.5 0 0 1 1.5 1.5v8a1.7 1.7 0 0 1-1.7 1.7H4.2A1.7 1.7 0 0 1 2.5 17.7v-8A1.5 1.5 0 0 1 4 8.2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="13.5" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  search: '<circle cx="10.6" cy="10.6" r="6.2" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M15.2 15.2L20 20" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  bell: '<path d="M6.2 16.5V11a5.8 5.8 0 0 1 11.6 0v5.5l1.6 2H4.6z" fill="currentColor" opacity=".2"/><path d="M6.2 16.5V11a5.8 5.8 0 0 1 11.6 0v5.5l1.6 2H4.6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 20.2a2.2 2.2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  wifi: '<path d="M3.5 9.5a12.5 12.5 0 0 1 17 0M6.6 12.9a8 8 0 0 1 10.8 0M9.5 16.2a3.8 3.8 0 0 1 5 0" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="12" cy="19.2" r="1.4" fill="currentColor"/>',
  volume: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" opacity=".22"/><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M15 9a4.5 4.5 0 0 1 0 6M17.5 6.5a8 8 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  battery: '<rect x="2.5" y="7.5" width="17" height="9.5" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="5" y="10" width="10" height="4.5" rx="1" fill="currentColor" opacity=".8"/><path d="M21 10.5v3.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  power: '<path d="M12 3v8" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><path d="M7 6.5a7.6 7.6 0 1 0 10 0" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  dnd: '<circle cx="12" cy="12" r="8.5" fill="currentColor" opacity=".16"/><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M7 7l10 10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  clock: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 7.2V12l3.4 2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  calendar: '<rect x="3.8" y="5.2" width="16.4" height="15" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.8 10h16.4M8 3.2v3.8M16 3.2v3.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="7.5" y="13" width="3" height="3" rx=".8" fill="currentColor" opacity=".7"/>',
  note: '<path d="M5 4.2h14v13.2l-3.4 3.4H5z" fill="currentColor" opacity=".14"/><path d="M5 4.2h14v13.2l-3.4 3.4H5zM15.6 20.6V17.4h3.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.2 9h7.6M8.2 12.5h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  clipboard: '<rect x="5" y="5.5" width="14" height="15" rx="2.2" fill="currentColor" opacity=".14"/><rect x="5" y="5.5" width="14" height="15" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="8.5" y="3.2" width="7" height="4" rx="1.4" fill="currentColor"/><path d="M8.2 11h7.6M8.2 14.5h7.6M8.2 18h4.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  check: '<path d="M5 12.5l4.4 4.4L19 6.8" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>',
  warning: '<path d="M12 3.5l9.2 16H2.8z" fill="currentColor" opacity=".2"/><path d="M12 3.5l9.2 16H2.8z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 9.4v4.8M12 17.1v.2" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
  error: '<circle cx="12" cy="12" r="8.8" fill="currentColor" opacity=".18"/><circle cx="12" cy="12" r="8.8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.6 8.6l6.8 6.8M15.4 8.6l-6.8 6.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  info: '<circle cx="12" cy="12" r="8.8" fill="currentColor" opacity=".15"/><circle cx="12" cy="12" r="8.8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 10.8v5.4M12 7.5v.2" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="10" rx="2.2" fill="currentColor" opacity=".2"/><rect x="5.5" y="10.5" width="13" height="10" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.6 0v2.7M12 14.2v2.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  layers: '<path d="M12 3.4l8.5 4.4L12 12.2 3.5 7.8z" fill="currentColor" opacity=".25"/><path d="M3.5 12L12 16.2 20.5 12M3.5 16.2L12 20.4l8.5-4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>',
  cast: '<path d="M3 5.5h18v13H3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7.5 14.2a3.8 3.8 0 0 1 3.8 3.8M7.5 10.4a7.6 7.6 0 0 1 7.6 7.6M12 18h.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  home: '<path d="M3.8 11.4L12 4l8.2 7.4M5.5 10v9.5h13V10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 19.5v-5h4v5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  monitor: '<rect x="3" y="4.5" width="18" height="12.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.5 20h7M12 17v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5" fill="currentColor" opacity=".4"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" fill="currentColor" opacity=".7"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" fill="currentColor" opacity=".7"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" fill="currentColor" opacity=".4"/>',
  list: '<path d="M8.5 6h12M8.5 12h12M8.5 18h12" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="4.2" cy="6" r="1.4" fill="currentColor"/><circle cx="4.2" cy="12" r="1.4" fill="currentColor"/><circle cx="4.2" cy="18" r="1.4" fill="currentColor"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  paste: '<rect x="5" y="5.5" width="14" height="15" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="8.5" y="3.2" width="7" height="4" rx="1.4" fill="currentColor"/><path d="M8.5 12h7M8.5 15.5h5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  edit: '<path d="M4 20l4.2-1 10.6-10.6-3.2-3.2L5 15.8zM13.8 7l3.2 3.2" fill="currentColor" opacity=".15"/><path d="M4 20l4.2-1 10.6-10.6-3.2-3.2L5 15.8zM13.8 7l3.2 3.2M4 20l.8-4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>',
  cut: '<circle cx="6.5" cy="7" r="2.4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="6.5" cy="17" r="2.4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.6 8.4L20 17M8.6 15.6L20 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  delete: '<path d="M4.5 7h15M9.2 7V4.5h5.6V7M6.4 7l.8 12.4h9.6L17.6 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  restoreItem: '<path d="M4 12a8 8 0 1 0 2.6-5.9M4 5v5h5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 8.5V12l2.8 1.7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  open: '<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v1H6.2L4 18z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M4.2 18l2.2-7h15l-2.4 7z" fill="currentColor" opacity=".2"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4.5 16.5V19a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-2.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4.5 16.5V19a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-2.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  undo: '<path d="M8 5L4 9l4 4M4 9h9a6 6 0 1 1 0 12h-3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  redo: '<path d="M16 5l4 4-4 4M20 9h-9a6 6 0 1 0 0 12h3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  save: '<path d="M4 4h13l3 3v13H4z" fill="currentColor" opacity=".14"/><path d="M4 4h13l3 3v13H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 4v6h8V4M8 20v-6h8v6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  refresh: '<path d="M19.5 8A8.5 8.5 0 1 0 20 15M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  dots: '<circle cx="5" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="19" cy="12" r="1.7" fill="currentColor"/>',
  send: '<path d="M20.5 3.5L3.5 10.2l6.2 2.3 2.3 6.2z" fill="currentColor" opacity=".2"/><path d="M20.5 3.5L3.5 10.2l6.2 2.3 2.3 6.2zM9.7 12.5l4.3-4.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>',
  code: '<path d="M8 7l-4.5 5L8 17M16 7l4.5 5L16 17M13.2 4.5l-2.4 15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2.2" fill="currentColor" opacity=".18"/><rect x="6" y="6" width="12" height="12" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="9.2" y="9.2" width="5.6" height="5.6" rx="1.2" fill="currentColor" opacity=".8"/><path d="M9 2.8V6M15 2.8V6M9 18v3.2M15 18v3.2M2.8 9H6M2.8 15H6M18 9h3.2M18 15h3.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  memory: '<rect x="3" y="7" width="18" height="10" rx="2" fill="currentColor" opacity=".15"/><rect x="3" y="7" width="18" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="6" y="10" width="4" height="4" rx=".7" fill="currentColor"/><rect x="12" y="10" width="4" height="4" rx=".7" fill="currentColor" opacity=".55"/><path d="M7 17v2.5M12 17v2.5M17 17v2.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  disk: '<ellipse cx="12" cy="6" rx="7.5" ry="3" fill="currentColor" opacity=".25"/><ellipse cx="12" cy="6" rx="7.5" ry="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  mouse: '<rect x="7" y="2.8" width="10" height="18.4" rx="5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3v6M7.3 9h9.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  rotate: '<path d="M4.5 12a7.5 7.5 0 1 1 2.4 5.5M4 12V7.5M4 12h4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  sun: '<circle cx="12" cy="12" r="4" fill="currentColor" opacity=".3"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3L7 7M17 17l1.7 1.7M18.7 5.3L17 7M7 17l-1.7 1.7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  key: '<circle cx="7.5" cy="14.5" r="3.8" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M10.5 11.5L20 2.5M15.5 7l2.8 2.8M13 9.5l2 2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  shield: '<path d="M12 2.8l7.5 3.5v6.2c0 4.2-2.8 7-7.5 8.7-4.7-1.7-7.5-4.5-7.5-8.7V6.3z" fill="currentColor" opacity=".16"/><path d="M12 2.8l7.5 3.5v6.2c0 4.2-2.8 7-7.5 8.7-4.7-1.7-7.5-4.5-7.5-8.7V6.3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.5 12l2.4 2.4 4.6-4.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  pin: '<path d="M9 3.5h6l-1 5 3.5 3.5v1.5h-11V12L10 8.5zM12 13.5V21" fill="currentColor" opacity=".18"/><path d="M9 3.5h6l-1 5 3.5 3.5v1.5h-11V12L10 8.5zM12 13.5V21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>',
  eye: '<path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12z" fill="currentColor" opacity=".14"/><path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  drag: '<circle cx="9" cy="6" r="1.4" fill="currentColor"/><circle cx="15" cy="6" r="1.4" fill="currentColor"/><circle cx="9" cy="12" r="1.4" fill="currentColor"/><circle cx="15" cy="12" r="1.4" fill="currentColor"/><circle cx="9" cy="18" r="1.4" fill="currentColor"/><circle cx="15" cy="18" r="1.4" fill="currentColor"/>',
  fullscreen: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
};
export function icon(name, cls = '', size = null) {
  const svg = ICONS[name] || ICONS.info;
  return `<span class="ui-icon ${cls}"${size ? ` style="width:${size}px;height:${size}px;font-size:${size}px"` : ''}><svg viewBox="0 0 24 24" fill="none" aria-hidden="true">${svg}</svg></span>`;
}
export function iconEl(name, cls = '', size = null) { return elFromHTML(icon(name, cls, size)); }

export const APP_META = {
  files: { name: '文件管理器', icon: 'files', accent: '#5b8dff', badge: 'blue' },
  spreadsheet: { name: '电子表格', icon: 'spreadsheet', accent: '#39c98a', badge: 'green' },
  widgets: { name: '小组件', icon: 'widgets', accent: '#ffb84d', badge: 'amber' },
  editor: { name: '文本与程序编辑器', icon: 'editor', accent: '#a889ff', badge: 'violet' },
  browser: { name: 'Chromium 浏览器', icon: 'browser', accent: '#58c9ff', badge: 'cyan' },
  tasks: { name: '任务与进程管理器', icon: 'tasks', accent: '#ff8d6b', badge: 'coral' },
  settings: { name: '设置', icon: 'settings', accent: '#b9b6d6', badge: 'slate' },
  player: { name: '三维场景播放器', icon: 'player', accent: '#ffc143', badge: 'gold' },
  charts: { name: '图表工作台', icon: 'charts', accent: '#67e8f9', badge: 'cyan' },
  projection: { name: '跨层投送', icon: 'projection', accent: '#ff9d5c', badge: 'amber' },
  manual: { name: '操作说明', icon: 'manual', accent: '#d7b6ff', badge: 'violet' },
  system: { name: '子系统', icon: 'system', accent: '#8f7bff', badge: 'violet' },
};
export function fileIconName(name) {
  const n = String(name || '').toLowerCase();
  if (n.endsWith('.sheet')) return 'sheet';
  if (n.endsWith('.scene')) return 'scene';
  if (n.endsWith('.rehearsal')) return 'rehearsal';
  if (n.endsWith('.snapshot')) return 'snapshot';
  if (n.endsWith('.nprog') || n.endsWith('.nbyte')) return 'program';
  if (n.endsWith('.kernel')) return 'kernel';
  if (n.endsWith('.md') || n.endsWith('.txt') || n.endsWith('.json') || n.endsWith('.log')) return 'text';
  return 'file';
}

export function fmtTime(sec, showHundredths = true) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  if (showHundredths) {
    const ss = Math.floor(r), cs = Math.floor((r - ss) * 100);
    return `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(Math.floor(r)).padStart(2, '0')}`;
}
export function fmtBytes(n) {
  n = Number(n) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
export function fmtKB(kb) {
  kb = Number(kb) || 0;
  if (kb < 1024) return `${kb.toFixed(kb < 10 && kb % 1 !== 0 ? 1 : 0)} KB`;
  return `${(kb / 1024).toFixed(kb < 10240 ? 1 : 0)} MB`;
}
export function fmtDate(ts, withTime = true) {
  const d = ts ? new Date(ts) : new Date();
  const p = (n) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())}`;
  return withTime ? `${date} ${p(d.getHours())}:${p(d.getMinutes())}` : date;
}
export function fmtClock(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

export function button(label, opts = {}) {
  // opts: {icon, testid, cls, title, onClick, dataset, aria}
  const b = h('button', {
    class: `ui-btn ${opts.cls || ''}`, type: 'button', testid: opts.testid,
    title: opts.title || opts.aria || label, dataset: opts.dataset, attrs: { 'aria-label': opts.aria || opts.title || label },
    on: { click: opts.onClick || (() => {}) },
  });
  if (opts.icon) b.insertAdjacentHTML('beforeend', icon(opts.icon));
  if (label) b.appendChild(h('span', { class: 'ui-btn-label', text: label }));
  if (opts.disabled) b.disabled = true;
  return b;
}

export function toastIcon(type) {
  return type === 'error' ? 'error' : type === 'warning' ? 'warning' : type === 'success' ? 'check' : 'info';
}
