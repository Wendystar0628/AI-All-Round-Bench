// The hub: a plate of a star atlas, one page per topic, two pages to a row on a wide screen. Every topic card in
// data/topics.json (format: website/hub/README.md) becomes a page in one of two layouts:
//   readout   a topic with a leaderboard: a text column, a window of sky beside it, the scale and its rows below;
//   panorama  every other topic: the text on top, a wide window under it. The window holds the topic's works
//             (feature "gallery"), its constellation (no feature), or a chart still being surveyed (status "soon").
// Everything drawn as sky stays inside the window; the rest of the page is plain paper. The hub knows no topic:
// a page is drawn from the card's own fields, its feature block by `feature.kind` (FEATURES below). Static text
// and settings come from the page (<script id="hub-data">, from site.config.mjs).
const html = document.documentElement;
const root = html.dataset.root || './';
const { lang, text: T, colorLogos } = JSON.parse(document.getElementById('hub-data').textContent);
const en = lang === 'en';
const colour = new Set(colorLogos);
const NS = 'http://www.w3.org/2000/svg';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fill = (s, vars) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
const dots = (d) => (d ? String(d).slice(0, 10).replace(/-/g, '.') : '');
const num = (v) => (v != null && v !== '' && Number.isFinite(+v) ? +v : null);
const one = (v) => (num(v) == null ? '—' : num(v).toFixed(1));
const shown = (v) => (v == null || v === '' ? '—' : String(v));
const safeUrl = (u) => (/^(\/|\.{0,2}\/|https?:)/.test(String(u ?? '')) ? String(u) : '#');
const safeColour = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c ?? '')) ? String(c) : '');
/** A {zh, en} label in the page's language (a plain string is taken as is). */
const say = (l) => (l && typeof l === 'object' ? (en ? l.en ?? l.zh : l.zh ?? l.en) : l) ?? '';
const pad2 = (n) => String(n).padStart(2, '0');
const r1 = (n) => Math.round(n * 10) / 10;

/** The four-point star: tips on the axes, sides curving in to a waist (the Stellar star). */
function star(x, y, R, waist = 0.4) {
  const k = (waist / Math.SQRT2 - 0.25) * 2 * R;
  const n = r1;
  return `M${n(x)} ${n(y - R)}q${n(k)} ${n(R - k)} ${n(R)} ${n(R)}q${n(k - R)} ${n(k)} ${n(-R)} ${n(R)}q${n(-k)} ${n(k - R)} ${n(-R)} ${n(-R)}q${n(R - k)} ${n(-k)} ${n(R)} ${n(-R)}z`;
}

/** A small seeded random source: the same topic id always draws the same sky. */
function seeded(text) {
  let a = 2166136261;
  for (const ch of String(text)) a = Math.imul(a ^ ch.codePointAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- the entrance timeline ----------
// The page's head marks <html class="is-entering"> and the moment it did (window.__hubT0) when motion is welcome.
// Everything that comes in later is given a delay that keeps it on that one timeline (ms from the start);
// if the topic data is late, the plate's part of the sequence starts when it arrives instead.
// Order: ruler and wordmark → the plate opens → window frames draw → their grids sweep in → constellations
// connect and works uncover → the readout scale extends → the ranked stars light → stillness.
const T0 = typeof window.__hubT0 === 'number' ? window.__hubT0 : performance.now();
const PLATE = 220; // when the plate starts to open
const PAGE = (i) => PLATE + 80 + i * 60; // when page i starts (its window frame begins to draw)
let shift = 0;
const since = () => performance.now() - T0;
const at = (ms) => `${Math.round(ms + shift - since())}ms`;
const anim = (kind, ms, du, style = '') =>
  ` data-in="${kind}" style="${style}--dl:${at(ms)}${du ? `;--du:${du}ms` : ''}"`;

// ---------- theme and language ----------

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
document.querySelector('[data-theme-toggle]')?.addEventListener('click', () => {
  const now = html.dataset.theme || (darkQuery.matches ? 'dark' : 'light');
  const next = now === 'dark' ? 'light' : 'dark';
  html.dataset.theme = next;
  try {
    localStorage.setItem('theme', next); // the key the topic sites read too
  } catch {}
});

// the language switch remembers the choice (the topic sites read the same key)
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('[data-lang-switch]');
  if (!a) return;
  try {
    localStorage.setItem('octa.lang', a.dataset.langSwitch);
  } catch {}
});

// ---------- the pages ----------

function logo(m) {
  const name = String(m?.logo || '').replace(/[^\w-]/g, '');
  if (!name) return '<span class="logo" aria-hidden="true"></span>';
  const c = colour.has(name);
  return `<span class="logo${c ? ' is-color' : ''}" style="--icon:url(&quot;${root}logos/${name}${c ? '-color' : ''}.svg&quot;)" aria-hidden="true"></span>`;
}

const GREEK = 'αβγδεζηθικλμνξοπρστυφχψω';
const STAR22 = 'M11 0Q11.72 10.28 22 11Q11.72 11.72 11 22Q10.28 11.72 0 11Q10.28 10.28 11 0Z';

/** kind "ranking": ordered rows { model, value, max }, read off a scale under the window (the window's width is
 *  the scale from 0 to max). Rows are named α, β, γ … in rank order: vendor mark, "name (effort)", the value,
 *  and a leader from 0 whose length is value / max with a star at its end; the first is the flare star. */
function ranking(f, b) {
  const items = Array.isArray(f.items) ? f.items : [];
  if (!items.length) return `<p class="feature-none">${esc(T.featureEmpty)}</p>`;
  const max = num(items[0]?.max);
  const row = (it, i) => {
    const m = it.model ?? {};
    const label = `${m.name ?? ''}${m.effort ? ` (${m.effort})` : ''}`;
    const value = num(it.value);
    const top = num(it.max);
    const share = value != null && top ? Math.max(0, Math.min(1, value / top)) : 0;
    const sr = [fill(T.rank, { n: i + 1 }), label, top ? fill(T.of, { value: one(value), max: shown(it.max) }) : one(value)].join(en ? ', ' : '，');
    const t = b + i * 38;
    return `<li class="rank-row${i === 0 ? ' is-best' : ''}"${anim('come', t, 0, `--v:${share};`)}>
      <span class="rank-who" aria-hidden="true">
        <span class="rank-g">${GREEK[i] ?? i + 1}</span>${logo(m)}
        <span class="mname" title="${esc(label)}"><span class="mname-text">${esc(m.name)}</span>${m.effort ? `<span class="mname-effort">(${esc(m.effort)})</span>` : ''}</span>
        <span class="rank-value">${one(value)}</span>
      </span>
      <span class="rank-track" aria-hidden="true">${top ? `<i class="rank-lead"${anim('extend', t + 20, 280)}></i><svg class="rank-star" viewBox="0 0 22 22"${anim('light', t + 300, 140)}><path d="${STAR22}"/></svg>` : ''}</span>
      <span class="sr-only">${esc(sr)}</span>
    </li>`;
  };
  const axis = max
    ? `<div class="rank-axis" aria-hidden="true"${anim('wipe', b + 40, 340)}>${[0, 0.5, 1]
        .map((p) => `<span style="--at:${p}">${shown(r1(max * p))}</span>`)
        .join('')}</div>`
    : '';
  return `<ol class="rank-list">${items.map(row).join('')}</ol>${axis}`;
}

/** kind "gallery": the works fill the page's window as a wall of plates. How many are shown, and in how many
 *  columns, follows from the window's shape (hangWall). A picture that can't be loaded leaves its place empty. */
function gallery(f, b) {
  const items = Array.isArray(f.items) ? f.items : [];
  if (!items.length) return '';
  const shot = (it, i) => {
    const label = [say(it.title), it.by].filter(Boolean).join(en ? ', ' : '，');
    const size = num(it.width) && num(it.height) ? ` width="${num(it.width)}" height="${num(it.height)}"` : '';
    return `<li class="shot"${anim('wipe', b + 260 + i * 45, 320)}><img src="${esc(safeUrl(it.src))}" alt="${esc(label)}"${size} decoding="async" onerror="this.remove()" /></li>`;
  };
  return `<ol class="wall">${items.map(shot).join('')}</ol>`;
}

// One drawing per feature kind; a new kind is one more entry here. `below` is drawn under the window and makes
// the page a readout; `inside` is drawn in the window of a panorama page.
const FEATURES = { ranking: { below: ranking }, gallery: { inside: gallery } };
const kindOf = (t) => (t.status !== 'soon' && t.url && FEATURES[t.feature?.kind]) || {};

function below(f, b, draw) {
  const title = say(f.title);
  return `<div class="topic-feature" data-kind="${esc(f.kind)}">
      ${title ? `<h4 class="feature-head"${anim('wipe', b - 60, 300)}><i aria-hidden="true">//</i>${esc(title)}</h4>` : ''}
      ${draw(f, b)}
    </div>`;
}

function card(t, i, all) {
  const soon = t.status === 'soon' || !t.url;
  const draft = !soon && t.status !== 'online';
  const name = en ? t.name_en || t.name : t.name;
  const other = en ? t.name : t.name_en;
  const href = en ? `${String(t.url ?? '').replace(/\/?$/, '/')}en/` : t.url;
  const accent = safeColour(t.accent);
  const stats = soon || !Array.isArray(t.stats) ? [] : t.stats;
  const b = PAGE(i);
  const kind = kindOf(t);
  const about = say(t.about);
  const notice = soon ? '' : say(t.feature?.notice);
  // two pages of one layout side by side share their rows, so their windows, rows and buttons line up;
  // the last page of an odd number has the whole width
  const beside = all[i ^ 1];
  const lined = beside && !!kindOf(beside).below === !!kind.below;
  const cls = ['topic', soon ? 'is-soon' : 'is-open', kind.below ? 'is-readout' : 'is-panorama', lined ? 'is-lined' : '', beside ? '' : 'is-alone'];
  const stat = (s) => `<div><dt>${esc(say(s.label))}</dt><dd>${esc(shown(s.value))}</dd></div>`;
  const style = [accent ? `--topic:${accent}` : '', `--dl-tab:${at(b)}`].filter(Boolean).join(';');
  return `<li class="${cls.filter(Boolean).join(' ')}" data-id="${esc(t.id)}" style="${style}">
    <div class="topic-id"${anim('wipe', b + 60, 380)}>
      <p class="topic-tag"><span class="topic-no">No.${pad2(i + 1)}</span>${other ? `<span class="topic-eyebrow" lang="${en ? 'zh-CN' : 'en'}"><i aria-hidden="true">//</i>${esc(other)}</span>` : ''}${soon ? `<span class="topic-mark">${esc(T.soon)}</span>` : ''}</p>
      <h3 class="topic-name">${soon ? esc(name) : `<a class="topic-link" href="${esc(safeUrl(href))}">${esc(name)}</a>`}</h3>
      ${about ? `<p class="topic-about">${esc(about)}</p>` : ''}
    </div>
    ${stats.length ? `<dl class="topic-stats"${anim('wipe', b + 140, 380)}>${stats.map(stat).join('')}</dl>` : ''}
    <div class="topic-window">${kind.inside ? kind.inside(t.feature, b) : ''}<svg class="win" aria-hidden="true" focusable="false"></svg></div>
    ${kind.below ? below(t.feature, b + 340, kind.below) : ''}
    ${soon ? '' : `<div class="topic-foot"${anim('wipe', b + 480, 320)}>
      <div class="topic-notes">
        ${notice ? `<p class="topic-notice">${esc(notice)}</p>` : ''}
        ${t.updated || draft ? `<p class="topic-date">${t.updated ? esc(fill(T.updated, { date: dots(t.updated) })) : ''}${draft ? `<span class="topic-draft"><b>${esc(T.draft)}</b>${esc(T.draftNote)}</span>` : ''}</p>` : ''}
      </div>
      <span class="topic-go" aria-hidden="true">${esc(T.open)}<svg viewBox="0 0 18 12"><path d="M0 6H16M11 1L16 6L11 11"/></svg></span>
    </div>`}
  </li>`;
}

// ---------- the windows: frame, grid, constellation ----------

// Figures relative to their brightest star (at 0,0): x in window widths (drawn to the left, mirrored when there is
// more room on the right), y in window heights upwards, then the magnitude. Edges join star indexes. Pages take
// them in turn, so no two neighbours share one.
const FIGURES = [
  { stars: [[0, 0, 1], [-0.12, -0.28, 2], [-0.36, -0.2, 3], [-0.5, -0.5, 2], [-0.24, -0.6, 2], [-0.06, -0.72, 3], [-0.64, -0.62, 3], [-0.42, -0.02, 3]], edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 1], [4, 5], [3, 6], [2, 7]] },
  { stars: [[0, 0, 1], [-0.13, -0.2, 3], [-0.27, -0.38, 2], [-0.43, -0.58, 2], [-0.1, -0.52, 3], [-0.47, -0.22, 2], [-0.58, -0.74, 3], [-0.02, -0.66, 2], [-0.6, -0.1, 3]], edges: [[0, 1], [1, 2], [2, 3], [2, 4], [2, 5], [3, 6], [4, 7], [5, 8]] },
  { stars: [[0, 0, 1], [-0.14, -0.34, 2], [-0.3, -0.1, 3], [-0.44, -0.42, 2], [-0.6, -0.2, 3], [-0.2, -0.66, 3], [-0.46, -0.74, 2]], edges: [[0, 1], [1, 2], [2, 3], [3, 4], [1, 5], [5, 6], [6, 3]] },
  { stars: [[0, 0, 1], [-0.1, -0.33, 3], [-0.2, -0.38, 2], [-0.3, -0.43, 3], [-0.02, -0.7, 2], [-0.44, -0.74, 2], [-0.42, -0.08, 2], [-0.25, -0.84, 3]], edges: [[0, 1], [1, 2], [2, 3], [1, 4], [3, 5], [4, 7], [7, 5], [3, 6]] },
];
const MAG = { 1: 8, 2: 5.2, 3: 3.7 };
const INSET = 16; // nothing drawn closer than this to the frame

const el = (name, attrs, cls) => {
  const e = document.createElementNS(NS, name);
  if (cls) e.setAttribute('class', cls);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  return e;
};
/** an element on the entrance timeline: `kind` draw | light | wipe, starting at `ms`, lasting `du` */
const timed = (e, kind, ms, du) => {
  e.dataset.in = kind;
  e.style.setProperty('--dl', at(ms));
  e.style.setProperty('--du', `${du}ms`);
  if (kind === 'draw') e.setAttribute('pathLength', '1');
  return e;
};

/** offset of an element inside `host` from layout (ignores the transforms of the entrance) */
function offset(node, host) {
  let x = 0;
  let y = 0;
  for (let n = node; n && n !== host; n = n.offsetParent) {
    x += n.offsetLeft;
    y += n.offsetTop;
  }
  return { x, y, w: node.offsetWidth, h: node.offsetHeight };
}

/** a segment from a to b, stopped short of both stars; `part` < 1 stops it part of the way */
function segment(a, b, ga, gb, part = 1) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d;
  const uy = dy / d;
  const x1 = a.x + ux * ga;
  const y1 = a.y + uy * ga;
  const len = Math.max(0, d - ga - gb) * part;
  return { x1, y1, x2: x1 + ux * len, y2: y1 + uy * len, ux, uy };
}
const pathOf = (s) => `M${r1(s.x1)} ${r1(s.y1)}L${r1(s.x2)} ${r1(s.y2)}`;

let maskNo = 0;
/** a mask that draws dashed lines in along their length during the entrance (dashes can't use pathLength) */
function revealMask(svg, W, H) {
  const id = `reveal-${++maskNo}`;
  const mask = el('mask', { id, maskUnits: 'userSpaceOnUse', x: -40, y: -40, width: W + 80, height: H + 80 });
  svg.append(mask);
  const add = (d, ms, du) =>
    mask.append(timed(el('path', { d, fill: 'none', stroke: '#fff', 'stroke-width': 8, 'stroke-linecap': 'square' }), 'draw', ms, du));
  return { url: `url(#${id})`, add };
}

/** the frame, its ticks and labels, and an even grid inside: `cols` columns, square cells unless `stepY` is given,
 *  counted from the bottom; a longer tick every `major` columns; returns the size of a cell */
function frame(svg, W, H, rand, { cols, stepY, major = 5, grid: lined = true, dashed, b }) {
  const step = W / cols;
  const dy = stepY ?? step;
  const rows = [];
  for (let y = H - dy; y > dy * 0.5; y -= dy) rows.push(y);
  if (lined) {
    const grid = el('g', {}, 'grid');
    for (let k = 1; k < cols; k++) grid.append(el('path', { d: `M${r1(k * step)} 0V${r1(H)}` }));
    rows.forEach((y) => grid.append(el('path', { d: `M0 ${r1(y)}H${r1(W)}` })));
    svg.append(timed(grid, 'wipe', b + 200, 360));
  }

  // ticks outside the frame on all four edges, the longer ones on top and bottom
  const ticks = el('g', {}, 'ticks');
  for (let k = 0; k <= cols; k++) {
    const x = r1(k * step);
    const len = k % major === 0 ? 7 : 4;
    ticks.append(el('path', { d: `M${x} 0V${-len}M${x} ${r1(H)}V${r1(H + len)}` }));
  }
  rows.forEach((y) => ticks.append(el('path', { d: `M0 ${r1(y)}H-4M${r1(W)} ${r1(y)}H${r1(W + 4)}` })));
  svg.append(timed(ticks, 'light', b + 300, 200));

  // a few coordinates on the map frame: right ascension along the top (growing to the left), declination on the right
  const h0 = Math.floor(rand() * 20);
  const d0 = (Math.floor(rand() * 7) - 3) * 10;
  const labels = el('g', {}, 'coord');
  const nRa = W >= 420 ? 5 : cols >= 8 ? 3 : 2;
  const ra = Array.from({ length: nRa }, (_, j) => Math.round((cols * (j + 1)) / (nRa + 1)));
  ra.forEach((k, n) => {
    const t = el('text', { x: r1(k * step), y: -12, 'text-anchor': 'middle' });
    t.textContent = `${pad2((h0 + ra.length - 1 - n) % 24)}h`;
    labels.append(t);
  });
  const dec = rows.length > 3 ? [rows[1], rows[3]] : rows.slice(0, 2);
  dec.forEach((y, n) => {
    const t = el('text', { x: r1(W + 9), y: r1(y + 3.5) });
    const d = d0 + (n + 1) * 10;
    t.textContent = `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)}°`;
    labels.append(t);
  });
  svg.append(timed(labels, 'light', b + 320, 200));

  const box = `M0.5 0.5H${r1(W - 0.5)}V${r1(H - 0.5)}H0.5Z`;
  if (dashed) {
    const reveal = revealMask(svg, W, H);
    svg.append(el('path', { d: box, mask: reveal.url }, 'frame is-dashed'));
    reveal.add(box, b, 360);
  } else {
    svg.append(timed(el('path', { d: box }, 'frame'), 'draw', b, 360));
  }
  return { step, dy };
}

/** the constellation's territory, the way an atlas draws it: the grid cells its lines pass through (and whatever
 *  they enclose), as one stepped area with a dashed boundary */
function territory(W, H, step, segments) {
  const cols = Math.round(W / step);
  const rows = Math.ceil(H / step - 0.02);
  const key = (c, r) => c * 1000 + r; // r counts from the bottom, like the grid
  const inside = new Set();
  const reach = step * 0.55;
  for (const [p, q] of segments) {
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / (step / 4)));
    for (let k = 0; k <= n; k++) {
      for (const [ox, oy] of [[0, 0], [reach, 0], [-reach, 0], [0, reach], [0, -reach], [reach * 0.7, reach * 0.7], [-reach * 0.7, reach * 0.7], [reach * 0.7, -reach * 0.7], [-reach * 0.7, -reach * 0.7]]) {
        const c = Math.floor((p.x + ((q.x - p.x) * k) / n + ox) / step);
        const r = Math.floor((H - (p.y + ((q.y - p.y) * k) / n + oy)) / step);
        if (c >= 0 && c < cols && r >= 0 && r < rows) inside.add(key(c, r));
      }
    }
  }
  // whatever can't be reached from outside the window belongs to it as well
  const out = new Set();
  const walk = [[-1, -1]];
  while (walk.length) {
    const [c, r] = walk.pop();
    if (c < -1 || r < -1 || c > cols || r > rows || inside.has(key(c, r)) || out.has(key(c, r))) continue;
    out.add(key(c, r));
    walk.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]);
  }
  const owned = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && !out.has(key(c, r));
  const X = (c) => r1(c * step);
  const Y = (r) => r1(Math.max(0, H - r * step));
  let area = '';
  let edge = '';
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      if (!owned(c, r)) continue;
      area += `M${X(c)} ${Y(r)}H${X(c + 1)}V${Y(r + 1)}H${X(c)}Z`;
      // the window's own frame already closes the area where it meets the edge
      if (c > 0 && !owned(c - 1, r)) edge += `M${X(c)} ${Y(r)}V${Y(r + 1)}`;
      if (c < cols - 1 && !owned(c + 1, r)) edge += `M${X(c + 1)} ${Y(r)}V${Y(r + 1)}`;
      if (r > 0 && !owned(c, r - 1)) edge += `M${X(c)} ${Y(r)}H${X(c + 1)}`;
      if (r < rows - 1 && !owned(c, r + 1)) edge += `M${X(c)} ${Y(r + 1)}H${X(c + 1)}`;
    }
  }
  return { area, edge };
}

const GAP = 6; // between the plates on a wall, and from the frame to them
/** hang the wall: as many whole rows of plates as fill the window, each as close to 16:9 as it can be, none too
 *  small to read; the rest stay hidden */
function hangWall(wall, W, H) {
  const shots = [...wall.children];
  let best = null;
  for (let cols = 1; cols <= 6; cols++) {
    for (let rows = 1; rows <= 6; rows++) {
      if (cols * rows > shots.length) continue;
      const w = (W - GAP * (cols + 1)) / cols;
      const h = (H - GAP * (rows + 1)) / rows;
      if (w <= 0 || h <= 0) continue;
      const cost = Math.abs(Math.log(w / h / (16 / 9))) * 2 + Math.abs(Math.log(w / 190));
      if (!best || cost < best.cost) best = { cost, cols, rows };
    }
  }
  const { cols, rows } = best ?? { cols: 1, rows: 1 };
  wall.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  wall.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
  shots.forEach((s, k) => (s.hidden = k >= cols * rows));
  return { cols, rows };
}

/** lay a figure out inside the window with its brightest star at (tx, ty) */
function place(fig, tx, ty, W, H) {
  const right = tx < W / 2; // more room on the right: mirror the figure
  const xs = fig.stars.map(([x]) => (right ? -x : x) * W);
  const ys = fig.stars.map(([, y]) => y * H);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const s = Math.min(
    1,
    minX < 0 ? (tx - INSET) / -minX : 1,
    maxX > 0 ? (W - INSET - tx) / maxX : 1,
    minY < 0 ? (ty - INSET) / -minY : 1,
  );
  return fig.stars.map(([, , m], k) => ({ x: tx + xs[k] * s, y: ty + ys[k] * s, m, r: MAG[m] }));
}

function drawWindow(li, i) {
  const win = li.querySelector('.topic-window');
  const svg = win?.querySelector('.win');
  if (!svg) return;
  const W = win.clientWidth;
  const H = win.clientHeight;
  if (!W || !H) return; // 还没排版出宽高时不画：网格步长会是 0；尺寸一出来 ResizeObserver 会再画一次
  svg.replaceChildren();
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const soon = li.classList.contains('is-soon');
  const rand = seeded(li.dataset.id || i);
  const b = PAGE(i);

  // a wall of works: the frame's divisions are the wall's, with a star wherever four plates meet
  const wall = win.querySelector('.wall');
  if (wall) {
    const { cols, rows } = hangWall(wall, W, H);
    frame(svg, W, H, rand, { cols: cols * 4, stepY: H / rows / 2, major: 4, grid: false, b });
    const pins = el('g', {});
    const px = (W - GAP) / cols;
    const py = (H - GAP) / rows;
    for (let c = 1; c < cols; c++) {
      for (let r = 1; r < rows; r++) pins.append(el('path', { d: star(c * px + GAP / 2, r * py + GAP / 2, 9, 0.34) }, 'pin'));
    }
    svg.append(timed(pins, 'light', b + 700, 200));
    return;
  }

  const fig = FIGURES[i % FIGURES.length];
  const rows = [...li.querySelectorAll('.rank-row')].slice(0, 3);
  // with a ranking, the window's width is the readout's scale: one grid column per tenth of it (per twentieth when wide)
  const tenths = W > 480 ? 20 : 10;
  const { step } = frame(svg, W, H, rand, rows.length ? { cols: tenths, major: tenths / 2, b } : { cols: Math.max(2, Math.round(W / 34)), dashed: soon, b });

  const lines = el('g', {});
  const marks = el('g', {});
  svg.append(lines, marks);

  // the brightest star stands right above the first ranked star, so one straight leader joins them
  const first = rows[0];
  const v = first ? Number(first.style.getPropertyValue('--v')) || 0 : soon ? 0.68 : 0.6;
  const edge = first ? 9 : INSET + 6; // above a score it may stand close to the frame, so that the leader is upright
  const tx = Math.min(W - edge, Math.max(edge, v * W));
  const stars = place(fig, tx, H * 0.8, W, H);

  // draw order: outwards from the brightest star, star by star
  const depth = stars.map(() => Infinity);
  depth[0] = 0;
  for (let changed = true; changed; ) {
    changed = false;
    for (const [a, c] of fig.edges) {
      if (depth[a] + 1 < depth[c]) (depth[c] = depth[a] + 1), (changed = true);
      if (depth[c] + 1 < depth[a]) (depth[a] = depth[c] + 1), (changed = true);
    }
  }
  const F = b + 320; // the constellation starts to connect
  const STEP = 60;
  const DU = 140;
  const litAt = (k) => F + depth[k] * STEP + (depth[k] ? DU - STEP : 0);

  // a few faint stray stars, inside the window only
  const loose = [];
  for (let guard = 0; loose.length < 5 && guard < 80; guard++) {
    const p = { x: INSET + rand() * (W - 2 * INSET), y: INSET + rand() * (H - 2 * INSET) };
    if ([...stars, ...loose].some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 24)) continue;
    loose.push(p);
  }

  if (!soon) {
    const land = territory(W, H, step, fig.edges.map(([a, c]) => [stars[a], stars[c]]));
    lines.append(timed(el('path', { d: land.area }, 'land'), 'light', F + 120, 420));
    lines.append(timed(el('path', { d: land.edge }, 'land-edge'), 'light', F + 260, 420));
    for (const [a, c] of fig.edges) {
      const [u, w] = depth[a] <= depth[c] ? [a, c] : [c, a];
      lines.append(timed(el('path', { d: pathOf(segment(stars[u], stars[w], stars[u].r + 4, stars[w].r + 4)) }, 'ln'), 'draw', F + depth[u] * STEP, DU));
    }
    stars.forEach((s, k) => marks.append(timed(el('path', { d: star(s.x, s.y, s.r, s.m === 1 ? 0.32 : 0.38) }, `st m${s.m}`), 'light', litAt(k), 140)));
    loose.forEach((p, k) => marks.append(timed(el('path', { d: star(p.x, p.y, 1.8 + (k % 2) * 0.6, 0.44) }, 'st faint'), 'light', F + 60 + k * 38, 140)));

    // the one leader out of the window: from the brightest star straight down to α on the readout scale
    if (first?.querySelector('.rank-star')) {
      const tr = offset(first.querySelector('.rank-track'), li);
      const wo = offset(win, li);
      const ay = tr.y + tr.h / 2 - wo.y;
      const ax = tr.x - wo.x + v * tr.w;
      const lit = b + 340 + 300; // when α lights (the first row's star, see ranking())
      const s = segment(stars[0], { x: ax, y: ay }, stars[0].r + 4, 14);
      lines.append(timed(el('path', { d: pathOf(s) }, 'ln lead'), 'draw', lit - 200, 200));
    }
    return;
  }

  // still being surveyed: hollow stars, construction lines in starlight cyan (some stopped half way with a
  // pencil tick), sight lines through the brightest star out to the frame, a radius struck round it, and a
  // protractor laid in the window's lower left corner
  const reveal = revealMask(svg, W, H);
  const dashed = el('g', { mask: reveal.url });
  lines.append(dashed);
  const eye = stars[0];
  const span = Math.min(H * 0.52, W * 0.3);
  const sight = el('g', {}, 'sight');
  sight.append(el('path', { d: `M0 ${r1(eye.y)}H${r1(eye.x - 14)}M${r1(eye.x + 14)} ${r1(eye.y)}H${r1(W)}M${r1(eye.x)} 0V${r1(eye.y - 14)}M${r1(eye.x)} ${r1(eye.y + 14)}V${r1(H)}` }));
  lines.append(timed(sight, 'wipe', b + 380, 420));
  const from = { x: eye.x + span * Math.cos(-0.12), y: eye.y + span * Math.sin(-0.12) };
  const to = { x: eye.x + span * Math.cos(-1.15), y: eye.y + span * Math.sin(-1.15) };
  if (from.x < W - 4 && to.y > 4) lines.append(timed(el('path', { d: `M${r1(from.x)} ${r1(from.y)}A${r1(span)} ${r1(span)} 0 0 0 ${r1(to.x)} ${r1(to.y)}` }, 'arc'), 'draw', b + 620, 300));
  fig.edges.forEach(([a, c], k) => {
    const [u, w] = depth[a] <= depth[c] ? [a, c] : [c, a];
    const part = k % 3 === 1 ? 0.4 + rand() * 0.25 : 1;
    const s = segment(stars[u], stars[w], stars[u].r + 5, stars[w].r + 5, part);
    const ms = F + depth[u] * STEP;
    const du = Math.round(DU * (0.4 + 0.6 * part));
    dashed.append(el('path', { d: pathOf(s) }, 'cl'));
    reveal.add(pathOf(s), ms, du);
    if (part < 1) {
      const tx2 = -s.uy * 4;
      const ty2 = s.ux * 4;
      lines.append(timed(el('path', { d: `M${r1(s.x2 - tx2)} ${r1(s.y2 - ty2)}L${r1(s.x2 + tx2)} ${r1(s.y2 + ty2)}` }, 'ce'), 'light', ms + du, 100));
    }
  });
  const R = Math.min(W, H) * 0.36;
  const arc = `M0 ${r1(H - R)}A${r1(R)} ${r1(R)} 0 0 1 ${r1(R)} ${r1(H)}`;
  lines.append(timed(el('path', { d: arc }, 'arc'), 'draw', b + 420, 360));
  const ticks = el('g', {}, 'arc-ticks');
  for (let k = 1; k < 9; k++) {
    const a = -Math.PI / 2 + (Math.PI / 2) * (k / 9);
    const len = k % 3 === 0 ? 8 : 4;
    const p = { x: Math.cos(a) * R, y: H + Math.sin(a) * R };
    const q = { x: Math.cos(a) * (R - len), y: H + Math.sin(a) * (R - len) };
    ticks.append(el('path', { d: `M${r1(p.x)} ${r1(p.y)}L${r1(q.x)} ${r1(q.y)}` }));
  }
  lines.append(timed(ticks, 'light', b + 700, 160));
  stars.forEach((s, k) => marks.append(timed(el('path', { d: star(s.x, s.y, s.r + 0.6, 0.4) }, 'cs'), 'light', litAt(k), 140)));
  loose.forEach((p, k) => marks.append(timed(el('path', { d: star(p.x, p.y, 2, 0.44) }, 'cs faint'), 'light', F + 60 + k * 38, 140)));
}

/** the plate: its edge (the top one is the ruler), a binding line between neighbouring pages, and a star where
 *  the lines cross */
function drawPlate() {
  const plate = document.querySelector('.plate');
  const svg = plate?.querySelector('.plate-sky');
  if (!svg) return;
  const W = plate.clientWidth;
  const H = plate.clientHeight;
  svg.replaceChildren();
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const cut = 52;
  svg.append(el('path', { d: `M${W - 0.5} 0V${H - cut}L${W - cut} ${H - 0.5}H0.5V0` }, 'edge'));

  const pages = [...plate.querySelectorAll('.topic')];
  const crossings = new Map();
  pages.forEach((li, k) => {
    if (!k) return;
    const side = Math.abs(pages[k - 1].offsetTop - li.offsetTop) < 2;
    const x = li.offsetLeft;
    const y = li.offsetTop;
    const len = side ? li.offsetHeight : W;
    const d = side ? `M${x} ${y + 24}V${y + len - 24}` : `M24 ${y}H${W - 24}`;
    const bind = el('g', {}, 'bind');
    bind.append(timed(el('path', { d }), 'draw', PLATE + 160, 460));
    const marks = el('g', {});
    const n = 6;
    for (let j = 1; j < n; j++) {
      const p = side ? { x, y: y + 24 + ((len - 48) * j) / n } : { x: 24 + ((W - 48) * j) / n, y };
      if (!side && Math.abs(p.x - W / 2) < 12) continue;
      marks.append(el('path', { d: side ? `M${p.x - 4} ${r1(p.y)}H${p.x + 4}` : `M${r1(p.x)} ${p.y - 4}V${p.y + 4}` }));
    }
    bind.append(timed(marks, 'light', PLATE + 520, 160));
    svg.append(bind);
    if (side) for (const end of [y, y + len]) if (end > 2 && end < H - 2) crossings.set(end, x);
  });
  for (const [y, x] of crossings) svg.append(timed(el('path', { d: star(x, y, 9, 0.34) }, 'crossing'), 'light', PLATE + 560, 200));
  pages.forEach(drawWindow);
}

// ---------- page ----------

const slot = document.querySelector('[data-slot="topics"]');
const note = (s) => `<li class="topics-note">${esc(s)}</li>`;

function fields(data, topics) {
  const open = topics.filter((t) => t.status === 'online').length;
  const n = topics.length;
  const parts = [
    data.updated ? fill(esc(T.dataUpdated), { date: `<b>${esc(dots(data.updated))}</b>` }) : '',
    n ? (en && n === 1 ? esc(T.countOne) : fill(esc(T.count), { n: `<b>${pad2(n)}</b>` })) : '',
    n ? fill(esc(T.openCount), { n: `<b>${pad2(open)}</b>` }) : '',
  ].filter(Boolean);
  const box = document.querySelector('[data-slot="fields"]');
  if (box) box.innerHTML = parts.map((p) => `<span>${p}</span>`).join('');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const atlas = document.querySelector('.atlas');
  let topics = [];
  try {
    const r = await (window.__hubData ?? fetch(`${root}data/topics.json`, { cache: 'no-cache' }));
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    topics = Array.isArray(data.topics) ? data.topics : [];
    shift = Math.max(0, since() - PLATE);
    slot.innerHTML = topics.length ? topics.map(card).join('') : note(T.empty);
    fields(data, topics);
    const up = document.querySelector('[data-slot="updated"]');
    if (up && data.updated) up.textContent = fill(T.dataUpdated, { date: dots(data.updated) });
  } catch (e) {
    console.error(e);
    slot.innerHTML = note(T.failed);
  }
  slot.removeAttribute('aria-busy');
  atlas.style.setProperty('--dl', at(PLATE));
  atlas.classList.add('is-on');
  // the windows are drawn from the laid-out page: once the font is in, and again whenever the plate changes size
  await Promise.race([document.fonts?.ready, sleep(700)]);
  drawPlate();
  let frameNo = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(frameNo);
    frameNo = requestAnimationFrame(drawPlate);
  }).observe(document.querySelector('.plate'));
  // the sequence ends; from here on the page is still
  setTimeout(() => html.classList.remove('is-entering'), Math.max(0, 1150 + shift + topics.length * 60 - since()));
}

main();
