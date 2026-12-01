import { svgEl } from './utils.js';

const paths = {
  files: ['M5 3h7l4 4v12H5z', 'M12 3v5h5', 'M8 13h6M8 16h6'],
  spreadsheet: ['M4 4h14v14H4z', 'M4 9h14M4 14h14M9 4v14M14 4v14'],
  browser: ['M3 5h16v13H3z', 'M3 9h16', 'M6 7h.1M9 7h.1', 'M9 12l-2 2 2 2M13 12l2 2-2 2'],
  settings: ['M10 2h4v3l2 1 3-1 2 3-2 2v3l2 2-2 3-3-1-2 1v3h-4v-3l-2-1-3 1-2-3 2-2v-3L1 8l2-3 3 1 2-1z', 'M14 8a3 3 0 1 0 0 6 3 3 0 0 0 0-6'],
  widgets: ['M3 3h6v6H3zM13 3h6v6h-6zM3 13h6v6H3zM13 13h6v6h-6z'],
  editor: ['M5 2h8l4 4v14H5z', 'M13 2v5h5', 'M8 11h6M8 14h6M8 17h4'],
  tasks: ['M3 4h16v4H3zM3 10h16v4H3zM3 16h10v4H3z'],
  player: ['M3 4h16v13H3z', 'M10 7l6 4-6 4z', 'M8 20h6'],
  charts: ['M3 3v16h17', 'M7 16v-5M12 16V7M17 16v-8'],
  systems: ['M9 2h4v5H9zM2 15h6v5H2zM14 15h6v5h-6z', 'M11 7v4M5 15v-4h12v4'],
  help: ['M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16', 'M8 7a2.3 2.3 0 1 1 3.4 2c-.9.5-1.4 1-1.4 2M10 14h.01'],
  folder: ['M2 5h7l2 2h9v11H2z', 'M2 9h18'],
  demo: ['M3 4h16v14H3z', 'M7 8h6M7 12h9M7 16h5'],
  trash: ['M5 6h12M8 6V3h6v3M6 6l1 13h8l1-13M9 9v7M13 9v7'],
  download: ['M10 2v11M6 9l4 4 4-4M3 16v3h14v-3'],
  document: ['M5 2h8l4 4v14H5z', 'M13 2v5h5', 'M8 11h6M8 14h6M8 17h4'],
  scene: ['M2 16l5-9 4 6 3-4 4 7z', 'M16 3h.01'],
  snapshot: ['M3 6h5l2-2h5l2 2h2v12H3z', 'M14 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6'],
  notification: ['M4 16V9a6 6 0 0 1 12 0v7l2 2H2z', 'M8 20h4'],
  search: ['M14 9a5 5 0 1 0 0 10 5 5 0 0 0 0-10', 'M13 13l6 6'],
  close: ['M5 5l10 10M15 5L5 15'],
  minimize: ['M4 14h12'],
  maximize: ['M4 4h12v12H4z'],
  restore: ['M6 6h10v10H6z', 'M3 8V3h5M17 12v5h-5'],
  play: ['M6 3l12 7-12 7z'],
  pause: ['M6 4h3v12H6zM13 4h3v12h-3z'],
  stop: ['M5 5h10v10H5z'],
  project: ['M2 4h12v10H2zM9 8h9v10H9z', 'M13 5l3-3M16 2h3v3'],
  helicopter: ['M3 10h11l4 3M8 10V7h5v3M6 7h9M14 13l-2 4M8 13l2 4M4 17h11', 'M17 6v6M15 9h4'],
  wifi: ['M2 6a14 14 0 0 1 16 0M5 9a9 9 0 0 1 10 0M8 12a4 4 0 0 1 4 0M10 15h.01'],
  volume: ['M3 8h4l4-4v12l-4-4H3z', 'M14 7a5 5 0 0 1 0 6'],
  moon: ['M15 3a7 7 0 1 0 2 11A8 8 0 0 1 15 3z'],
  power: ['M10 2v8M5 5a8 8 0 1 0 10 0']
};

const palettes = {
  files: ['#ffd166', '#b77b16'], spreadsheet: ['#69d5a5', '#237a58'], browser: ['#7cc7ff', '#326dc4'],
  settings: ['#b7c4d8', '#65758f'], widgets: ['#c5a7ff', '#7050c9'], editor: ['#8dd7e8', '#357895'],
  tasks: ['#ff9f7d', '#b84f39'], player: ['#a78bfa', '#5b3dc4'], charts: ['#6ee7c7', '#268b78'],
  systems: ['#7dd3fc', '#3667a8'], help: ['#f5d98c', '#a67d25'], folder: ['#ffd166', '#b77b16'],
  demo: ['#9fb8ff', '#536ec4'], trash: ['#c5d0e2', '#71829e'], download: ['#78d7ff', '#2d76b9'],
  document: ['#e5edf9', '#8092ad'], scene: ['#b49aff', '#6547c8'], snapshot: ['#7ce0b6', '#2b8d6e'],
  notification: ['#ffd166', '#b77b16'], search: ['#c7d4e8', '#71839f'], close: ['#ff8b98', '#b83c4b'],
  minimize: ['#c7d4e8', '#71839f'], maximize: ['#c7d4e8', '#71839f'], restore: ['#c7d4e8', '#71839f'],
  play: ['#ffd166', '#b77b16'], pause: ['#ffd166', '#b77b16'], stop: ['#ff8b98', '#b83c4b'],
  project: ['#a78bfa', '#5b3dc4'], helicopter: ['#b49aff', '#ffd166'], wifi: ['#7dd3fc', '#3667a8'],
  volume: ['#9fb8ff', '#536ec4'], moon: ['#c5a7ff', '#7050c9'], power: ['#ff9f7d', '#b84f39']
};

export function icon(name, className = 'icon-art') {
  const [a, b] = palettes[name] || palettes.document;
  const svg = svgEl('svg', { viewBox: '0 0 20 20', class: className, 'aria-hidden': 'true' });
  const defs = svgEl('defs');
  const grad = svgEl('linearGradient', { id: `g-${name}-${Math.random().toString(36).slice(2, 7)}`, x1: '0', y1: '0', x2: '1', y2: '1' });
  grad.append(svgEl('stop', { offset: '0', 'stop-color': a }), svgEl('stop', { offset: '1', 'stop-color': b })); defs.append(grad); svg.append(defs);
  for (const d of paths[name] || paths.document) svg.append(svgEl('path', { d, fill: 'none', stroke: `url(#${grad.id})`, 'stroke-width': 1.45, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return svg;
}
