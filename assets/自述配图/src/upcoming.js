/* Skeleton and drawing helpers of the standard figure for a topic in preparation (look: upcoming.css).
   A figure page only calls upcoming({...}) with its own content; canvas 960x440:
     name   { zh: 'AI模型考古', en: ['AI Model', 'Archaeology'] }   the English name in its two display lines
     about  [zh, en]             one sentence on what the topic does; <br> in the Chinese one keeps words whole
     foot   [[zh, en], ...]      one or two short notes on the bottom line (HTML allowed)
     draw   (c) => {}            the topic's own drawing inside the window, see the helpers below
   Colours carry meaning: settled = solid violet (star, line, bar), still open = hollow star / cyan construction line. */
const EN = document.documentElement.lang === 'en';
const T = (zh, en) => EN ? en : zh;

function upcoming({ name, about, foot, draw }) {
  const U = 43, COLS = 14, ROWS = 7, W = U * COLS, H = U * ROWS;
  const t = (pair) => T(...pair);
  document.body.innerHTML = `
    <div class="frame">
      <div class="up-id">
        <span class="eyebrow slash">AI All-Round Bench</span>
        <h1>${EN ? name.en[0] : name.zh}</h1>
        <div class="latin hollow">${EN ? name.en[1] : name.en.join('<br>')}</div>
        <span class="soon">${T('筹备中', 'In preparation')}</span>
        <p class="desc">${t(about)}</p>
      </div>
      <svg class="up-win" viewBox="0 0 ${W} ${H}"></svg>
      <div class="up-foot">${foot.map((f) => `<span>${t(f)}</span>`).join('')}</div>
    </div>`;
  const svg = document.querySelector('.up-win');
  const add = (tag, cls, attrs, text) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    e.setAttribute('class', cls);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text != null) e.textContent = text;
    svg.append(e);
    return e;
  };
  const path = (cls, d) => add('path', cls, { d });
  const c = {
    U, W, H, path,
    /** text; anchor start | middle | end. Class t-out for the scale above the window */
    text: (x, y, s, cls = '', anchor = 'start') => add('text', cls, { x, y, 'text-anchor': anchor }, s),
    /** text on a lime block: the one thing to notice */
    mark(x, y, s) {
      const box = add('rect', 't-mark', {}), w = c.text(x + 4, y, s, 't-b').getComputedTextLength();
      for (const [k, v] of Object.entries({ x, y: y - 15, width: w + 8, height: 20 })) box.setAttribute(k, v);
    },
    /** four-point star; set = settled (solid), otherwise a hollow place */
    star(x, y, r, set) {
      const k = 0.13 * r;
      path(set ? 's-set' : 's-open', `M${x} ${y - r}Q${x + k} ${y - k} ${x + r} ${y}Q${x + k} ${y + k} ${x} ${y + r}` +
        `Q${x - k} ${y + k} ${x - r} ${y}Q${x - k} ${y - k} ${x} ${y - r}Z`);
    },
    /** line between two stars, stopping `gap` short of both; part < 1 leaves an open line half drawn, with a pencil tick */
    line([x1, y1], [x2, y2], { set = false, gap = 11, part = 1 } = {}) {
      const d = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / d, uy = (y2 - y1) / d, end = gap + (d - 2 * gap) * part;
      const ex = x1 + ux * end, ey = y1 + uy * end;
      path(set ? 'l-set' : 'l-open', `M${x1 + ux * gap} ${y1 + uy * gap}L${ex} ${ey}`);
      if (part < 1) path('l-stop', `M${ex - uy * 5} ${ey + ux * 5}L${ex + uy * 5} ${ey - ux * 5}`);
    },
    /** protractor arc around a point, from angle a to b in degrees (0 = right, 90 = down) */
    arc(x, y, r, a, b) {
      const p = (deg, rr) => [x + rr * Math.cos(deg * Math.PI / 180), y + rr * Math.sin(deg * Math.PI / 180)].join(' ');
      let d = `M${p(a, r)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${p(b, r)}`;
      for (let k = 0, n = Math.round((b - a) / 15); k <= n; k++) d += `M${p(a + (b - a) * k / n, r)}L${p(a + (b - a) * k / n, r + (k % 3 ? 3 : 6))}`;
      path('arc', d);
    },
  };
  document.fonts.load('700 14px Saira').then(() => document.fonts.ready).then(() => {
    add('rect', 'sheet', { width: W, height: H });
    let grid = '', ticks = '';
    for (let k = 1; k < COLS; k++) grid += `M${k * U + .5} 0V${H}`;
    for (let k = 1; k < ROWS; k++) grid += `M0 ${k * U + .5}H${W}`;
    for (let k = 0; k <= COLS; k++) ticks += `M${k * U + .5} ${H + 2}v${k % 7 ? 4 : 7}`;
    for (let k = 0; k <= ROWS; k++) ticks += `M-2 ${k * U + .5}h-4M${W + 2} ${k * U + .5}h4`;
    path('grid', grid);
    path('ticks', ticks);
    path('frame-line', `M0 0H${W}V${H}H0Z`);
    draw(c);
  });
}
