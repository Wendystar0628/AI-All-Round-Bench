// DOM 小工具与内联图标
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function fmt(v, digits = 2) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return String(v ?? 0);
  const p = 10 ** digits;
  const r = Math.round(v * p) / p;
  return Object.is(r, -0) ? '0' : String(r);
}
export function fmtVec(v, digits = 2) {
  if (!Array.isArray(v)) return fmt(v, digits);
  return v.map((x) => fmt(x, digits)).join(', ');
}

const IC = {
  shape: '<rect x="3" y="3" width="10" height="10" rx="1.5"/><path d="M6.5 3v10M3 6.5h10"/>',
  ellipse: '<ellipse cx="8" cy="8" rx="6" ry="5"/>',
  text: '<path d="M3 4h10M8 4v9M5.5 13h5"/>',
  null: '<circle cx="8" cy="8" r="1.4" fill="currentColor"/><path d="M8 2v3M8 11v3M2 8h3M11 8h3"/>',
  adjustment: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5v11"/><path d="M8 3.5a4.5 4.5 0 000 9z" fill="currentColor" stroke="none"/>',
  precomp: '<rect x="3" y="4" width="8" height="8" rx="1"/><path d="M6 2h7v7"/>',
  camera: '<rect x="2" y="5" width="8.5" height="7" rx="1.2"/><path d="M10.5 7.5l3.5-2v6l-3.5-2z"/>',
  light: '<path d="M8 2v2M3.5 4.5l1.4 1.4M12.5 4.5l-1.4 1.4M4 9h8l-1 2H5L4 9z"/><circle cx="8" cy="6.5" r="2"/>',
  geometry: '<path d="M8 1.8l5.5 3.1v6.2L8 14.2l-5.5-3.1V4.9z"/><path d="M2.5 4.9L8 8l5.5-3.1M8 8v6.2"/>',
  particles: '<path d="M8 2l1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/><circle cx="13" cy="3" r="1" fill="currentColor" stroke="none"/><circle cx="3" cy="12" r="1" fill="currentColor" stroke="none"/>',
  audio: '<path d="M2 6h2l3-3v10l-3-3H2z"/><path d="M10 5.5c1.2 1.4 1.2 3.6 0 5M12.2 3.5c2.2 2.4 2.2 6.6 0 9"/>',
  field: '<circle cx="8" cy="8" r="5.5" stroke-dasharray="2.2 2"/><circle cx="8" cy="8" r="1.6" fill="currentColor" stroke="none"/>',
  folder: '<path d="M2 4.5h5l1.5 1.5H14v7H2z"/>',
  eye: '<path d="M1.5 8s2.4-4.2 6.5-4.2S14.5 8 14.5 8s-2.4 4.2-6.5 4.2S1.5 8 1.5 8z"/><circle cx="8" cy="8" r="1.8"/>',
  eyeOff: '<path d="M2 2l12 12M6.2 4.1A7 7 0 018 3.8c4.1 0 6.5 4.2 6.5 4.2a11 11 0 01-2.3 2.7M4.2 5.4A11 11 0 001.5 8s2.4 4.2 6.5 4.2c.9 0 1.7-.2 2.5-.5"/>',
  lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5.2a2.5 2.5 0 015 0V7"/>',
  unlock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5.2a2.5 2.5 0 014.7-1.1"/>',
  stopwatch: '<circle cx="8" cy="9" r="4.5"/><path d="M8 6.8V9l1.5 1.2M6.5 2.5h3M8 2.5V4.5M11.8 5.2l.9-.9"/>',
  key: '<path d="M8 2.2l4.5 5.8-4.5 5.8L3.5 8z" fill="currentColor" stroke="none"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  trash: '<path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5M6.7 7v4M9.3 7v4"/>',
  copy: '<rect x="5" y="5" width="8" height="8" rx="1"/><path d="M3 11V3h8"/>',
  up: '<path d="M4 10l4-4 4 4"/>',
  down: '<path d="M4 6l4 4 4-4"/>',
  right: '<path d="M6 3.5L10.5 8 6 12.5"/>',
  select: '<path d="M4 2.5l8 5.2-3.6.9 2.2 4.1-1.7.9-2.2-4.1L4 11.6z" fill="currentColor" stroke="none"/>',
  pen: '<path d="M3 13l1-4 6.5-6.5 2 2L6 11z"/><path d="M9.5 3.5l2 2"/>',
  anchor: '<circle cx="8" cy="4" r="1.6"/><path d="M8 5.6V14M4 9H2.5a5.5 5.5 0 0011 0H12M5.3 7.3L8 10l2.7-2.7"/>',
  rotate: '<path d="M12.8 6.2A5.2 5.2 0 103 9"/><path d="M13 2.5v4h-4"/>',
  fx: '<path d="M4 13c1.5 0 1.6-1.5 2-4l.6-3c.3-1.8.8-3 2.4-3M3 7h5M9 8l4 5M13 8l-4 5"/>',
  mask: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5v11" stroke-dasharray="2 1.5"/>',
  node: '<circle cx="3.5" cy="4" r="1.5"/><circle cx="12.5" cy="12" r="1.5"/><path d="M5 4h3a2 2 0 012 2v4a2 2 0 002 2"/>',
  help: '<circle cx="8" cy="8" r="6"/><path d="M6.2 6.1a1.9 1.9 0 113.3 1.4c-.8.6-1.5 1-1.5 2M8 11.8v.2"/>',
  loop: '<path d="M3 6.5A3 3 0 016 3.5h7M11 1.5l2 2-2 2M13 9.5a3 3 0 01-3 3H3M5 14.5l-2-2 2-2"/>',
  save: '<path d="M3 2.5h8l2 2v9H3z"/><path d="M5 2.5v4h5v-4M5.5 10h5v3.5h-5z"/>',
  open: '<path d="M2 5h5l1.3 1.5H14l-2 6.5H2z"/>',
  grid: '<path d="M2 5.5h12M2 10.5h12M5.5 2v12M10.5 2v12"/>',
  gizmo: '<path d="M3 13L13 3M8 3h5v5"/>',
  info: '<circle cx="8" cy="8" r="6"/><path d="M8 7v4M8 5v.2"/>',
  check: '<path d="M3 8.5l3.2 3L13 4.5"/>',
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  search: '<circle cx="7" cy="7" r="4"/><path d="M10 10l3.5 3.5"/>',
  spark: '<path d="M8 1.5l1.4 4.1 4.1 1.4-4.1 1.4L8 12.5 6.6 8.4 2.5 7l4.1-1.4z"/>',
  drag: '<circle cx="5" cy="4" r=".9" fill="currentColor" stroke="none"/><circle cx="11" cy="4" r=".9" fill="currentColor" stroke="none"/><circle cx="5" cy="8" r=".9" fill="currentColor" stroke="none"/><circle cx="11" cy="8" r=".9" fill="currentColor" stroke="none"/><circle cx="5" cy="12" r=".9" fill="currentColor" stroke="none"/><circle cx="11" cy="12" r=".9" fill="currentColor" stroke="none"/>',
};

export function icon(name, size = 14, cls = '') {
  const body = IC[name] || IC.info;
  return `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

export const TYPE_META = {
  shape: { label: '形状', color: '#ff9a52', icon: 'shape' },
  text: { label: '文字', color: '#f0c35a', icon: 'text' },
  null: { label: '空对象', color: '#9da6b8', icon: 'null' },
  adjustment: { label: '调整层', color: '#b48cff', icon: 'adjustment' },
  precomp: { label: '预合成', color: '#c79bff', icon: 'precomp' },
  camera: { label: '摄像机', color: '#57c7c2', icon: 'camera' },
  light: { label: '灯光', color: '#f0c35a', icon: 'light' },
  geometry: { label: '三维几何', color: '#ff8a3d', icon: 'geometry' },
  particles: { label: '粒子', color: '#ff6e6e', icon: 'particles' },
  audio: { label: '音色', color: '#7fc77c', icon: 'audio' },
  field: { label: '空间场', color: '#b48cff', icon: 'field' },
  node: { label: '节点', color: '#57c7c2', icon: 'node' },
};
