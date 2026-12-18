// Crisp minimal custom SVG icon set (1.7px uniform stroke)

const ICONS = {
  cursor: '<path d="M4 3l12 8.5-5.2 1.2L14 19l-2.2 1-3.1-6.2L4 17V3z"/>',
  anchor: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  pen: '<path d="M12 19l7-7-4-4-7 7-1 5 5-1z"/><path d="M15 8l3-3 3 3-3 3"/>',
  rect: '<rect x="4" y="5" width="16" height="14" rx="2"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="8" ry="6"/>',
  text: '<path d="M5 6h14M12 6v13M9 19h6"/>',
  pin: '<path d="M12 22s7-6.2 7-12a7 7 0 10-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>',
  volume: '<path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13"/>',
  volumeMute: '<path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/>',
  play: '<path d="M6 4l14 8-14 8V4z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',
  stepBack: '<path d="M18 5v14M14 12L6 6v12l8-6z"/>',
  stepFwd: '<path d="M6 5v14M10 12l8-6v12l-8-6z"/>',
  prevKf: '<path d="M6 5v14M14 7l5 5-5 5-5-5 5-5z"/>',
  nextKf: '<path d="M18 5v14M10 7l5 5-5 5-5-5 5-5z"/>',
  loop: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 014-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 01-4 4H3"/>',
  timeline: '<path d="M3 6h18M3 12h12M3 18h15"/>',
  curve: '<path d="M3 18C8 18 8 6 14 6s5 8 7 8"/>',
  nodes: '<rect x="3" y="4" width="6" height="5" rx="1"/><rect x="15" y="4" width="6" height="5" rx="1"/><rect x="9" y="15" width="6" height="5" rx="1"/><path d="M9 6.5h6M12 9v6"/>',
};

export function iconSvg(name) {
  return `<svg viewBox="0 0 24 24">${ICONS[name] || ''}</svg>`;
}

export function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    const key = el.getAttribute('data-icon');
    el.innerHTML = iconSvg(key);
  });
}
