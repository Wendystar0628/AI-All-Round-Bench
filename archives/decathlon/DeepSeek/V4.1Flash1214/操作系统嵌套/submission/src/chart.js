// Chart data preparation and 2D drawing.  Shared by the root data service
// (for validation) and by subsystem chart processes (for real drawing).

export const PALETTES = {
  aurora: ['#61e4ff', '#ffc54a', '#b18cff', '#ff7f9f', '#62e6a8', '#f7a35c'],
  dusk: ['#ffb347', '#ff6f7d', '#ffd76e', '#c58cff', '#6fd6ff', '#8de6a2'],
  ocean: ['#5ad8ff', '#6d8dff', '#72f0c4', '#c2a4ff', '#ffd166', '#ff8fa3'],
  ember: ['#ff8b4d', '#ffd166', '#ff6174', '#c08cff', '#65d6f2', '#7fe3a1'],
};

export function colToIndex(col) {
  const s = String(col || '').toUpperCase().replace(/[^A-Z]/g, '');
  let n = 0;
  for (const ch of s) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
export function parseRange(range) {
  const m = /^\s*\$?([A-Za-z]+)\$?(\d+)\s*:\s*\$?([A-Za-z]+)\$?(\d+)\s*$/.exec(String(range || ''));
  if (!m) return null;
  const c1 = colToIndex(m[1]), r1 = parseInt(m[2], 10), c2 = colToIndex(m[3]), r2 = parseInt(m[4], 10);
  if (c1 < 0 || c2 < c1 || r1 < 1 || r2 < r1) return null;
  return { c1, r1, c2, r2, startCol: c1, startRow: r1, rows: r2 - r1 + 1, cols: c2 - c1 + 1 };
}
export function rangeLabel(c1, r1, c2, r2) {
  const colName = (i) => { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  return `${colName(c1)}${r1}:${colName(c2)}${r2}`;
}
export function parseSeriesList(text, startCol, maxCols) {
  const parts = String(text || '').split(/[,，\s]+/).filter(Boolean);
  const out = [];
  for (const p of parts) {
    const trimmed = p.trim();
    const rm = /^([A-Za-z]+)\s*[-:]\s*([A-Za-z]+)$/.exec(trimmed);
    if (rm) {
      const a = colToIndex(rm[1]), b = colToIndex(rm[2]);
      for (let c = Math.min(a, b); c <= Math.max(a, b); c++) out.push(c - startCol);
    } else {
      const ci = colToIndex(trimmed);
      if (ci >= 0) out.push(ci - startCol);
    }
  }
  return [...new Set(out)].filter((i) => i >= 0 && i < maxCols);
}

function numeric(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') {
    const s = v.trim().replace(/[,，\s]/g, '');
    if (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return Number(s);
  }
  return 0;
}
function formatValue(v) {
  if (!Number.isFinite(v)) return '—';
  const r = Math.round(v * 100) / 100;
  return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

// Build a chart model from a complete selection snapshot:
// raw = {values: [[...]], startCol, startRow, range, version, docId, title}
export function buildChartModel(raw, cfg, settings = {}) {
  const errors = [];
  const values = raw?.values || [];
  const range = raw?.range || cfg?.range || '';
  const parsed = parseRange(range);
  const startCol = raw.startCol ?? parsed?.startCol ?? 0;
  const startRow = raw.startRow ?? parsed?.startRow ?? 1;
  const head = values[0] || [];
  const cols = head.length;
  let labelIdx = colToIndex(cfg.labelColumn || 'A') - startCol;
  if (labelIdx < 0 || labelIdx >= cols) { errors.push('标签列不在所选区域内'); labelIdx = -1; }
  let seriesIdx = parseSeriesList(cfg.series || cfg.seriesColumns || '', startCol, cols);
  if (!seriesIdx.length) {
    // default to the last numeric-looking column
    for (let i = cols - 1; i >= 0; i--) {
      if (i !== labelIdx && values.slice(1).some((r) => numeric(r[i]) !== 0)) { seriesIdx = [i]; break; }
    }
  }
  if (!seriesIdx.length) errors.push('没有可用的数值列');
  const labels = [];
  const groups = new Map();
  const agg = settings.aggregation || 'sum';
  const colName = (ci) => { let s = ''; ci += 1; while (ci > 0) { const m = (ci - 1) % 26; s = String.fromCharCode(65 + m) + s; ci = Math.floor((ci - 1) / 26); } return s; };
  const series = seriesIdx.map((ci) => ({
    name: String(head[ci] ?? (colName(startCol + ci))).trim() || colName(startCol + ci),
    col: colName(startCol + ci), agg: [], values: [],
  }));
  for (let r = 1; r < values.length; r++) {
    const row = values[r] || [];
    const lab = labelIdx >= 0 ? String(row[labelIdx] ?? '') : `第 ${r + startRow} 行`;
    const label = lab === '' ? `（空 ${r}）` : lab;
    let g = groups.get(label);
    if (!g) { g = { label, acc: seriesIdx.map(() => ({ sum: 0, max: -Infinity, count: 0 })) }; groups.set(label, g); labels.push(label); }
    for (let s = 0; s < seriesIdx.length; s++) {
      const v = numeric(row[seriesIdx[s]]);
      const a = g.acc[s];
      a.sum += v; a.count += 1; if (v > a.max) a.max = v;
    }
  }
  for (const label of labels) {
    const g = groups.get(label);
    for (let s = 0; s < series.length; s++) {
      const a = g.acc[s];
      let v = a.sum;
      if (agg === 'avg') v = a.count ? a.sum / a.count : 0;
      else if (agg === 'max') v = a.count ? a.max : 0;
      else if (agg === 'count') v = a.count;
      series[s].values.push(Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : 0);
    }
  }
  const palette = PALETTES[settings.palette] || PALETTES.aurora;
  const seriesOut = series.map((s, i) => ({ name: s.name, col: s.col, color: palette[i % palette.length], values: s.values }));
  return {
    format: 'nested-chart-model-v1',
    title: raw?.title ? String(raw.title) : (raw?.docId ? '根系统实时数据' : '实时图表'),
    subtitle: `${raw?.docId || ''}${raw?.docId ? ' · ' : ''}${range}`,
    labels, series: seriesOut, version: raw?.version || 0, range, chartType: cfg.chartType || 'bar',
    aggregation: agg, settings: { ...settings }, errors, raw, ts: raw?.ts || 0,
  };
}

export function emptyChartModel(cfg = {}) {
  return {
    format: 'nested-chart-model-v1', title: '尚未连接数据源', subtitle: `${cfg.range || 'A1:D4'}`,
    labels: [], series: [], version: 0, range: cfg.range || 'A1:D4', chartType: cfg.chartType || 'bar',
    aggregation: 'sum', settings: {}, errors: [], raw: null, ts: 0,
  };
}

export function interpolateModel(from, to, k) {
  if (!from || !from.labels || from.labels.length !== to.labels.length || from.series.length !== to.series.length ||
      from.chartType !== to.chartType || from.series.some((s, i) => s.name !== to.series[i].name)) {
    return to;
  }
  if (k >= 1) return to;
  return {
    ...to,
    series: to.series.map((s, i) => ({
      ...s,
      values: s.values.map((v, j) => {
        const prev = from.series[i].values[j] ?? 0;
        return prev + (v - prev) * k;
      }),
    })),
  };
}

function niceMax(maxV, minV) {
  let hi = Math.max(maxV, 0), lo = Math.min(minV, 0);
  if (hi === lo) { hi = lo + 1; }
  const span = hi - lo;
  const pow = Math.pow(10, Math.floor(Math.log10(Math.max(1e-9, span))));
  const step0 = pow / 2;
  const step = span / step0 > 6 ? pow : span / step0 > 3 ? pow / 2 : pow / 4;
  hi = Math.ceil(hi / step) * step;
  lo = Math.floor(lo / step) * step;
  if (hi === lo) hi = lo + step;
  return { lo, hi, step };
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Draw the chart into a 2D canvas (CSS pixel coordinates, DPR aware).
// opts: {hover, selected, progress, fromModel, status, compact, banner}
export function drawChart(canvas, model, opts = {}) {
  if (!canvas) return null;
  const cssW = Math.max(120, Math.round(canvas.clientWidth || opts.width || 400));
  const cssH = Math.max(100, Math.round(canvas.clientHeight || opts.height || 260));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const pw = Math.round(cssW * dpr), ph = Math.round(cssH * dpr);
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  const settings = model.settings || {};
  const compact = !!opts.compact || cssH < 200;
  const accent = opts.accent || '#ffc44d';
  const textMain = '#f0edff', textMuted = '#9f9ab9', gridColor = 'rgba(230,225,255,0.09)';
  const padL = compact ? 36 : 50, padR = compact ? 14 : 20, padT = compact ? 22 : 30, padB = compact ? 34 : 48;
  const plotW = Math.max(20, cssW - padL - padR);
  const plotH = Math.max(20, cssH - padT - padB);
  const plotX = padL, plotY = padT;

  // Header / errors
  if (opts.banner) {
    ctx.save();
    ctx.font = '600 11px "Segoe UI", "Microsoft YaHei", sans-serif';
    const txt = opts.banner;
    const tw = Math.min(plotW, ctx.measureText(txt).width + 18);
    ctx.fillStyle = 'rgba(255,169,64,0.16)'; roundRect(ctx, padL, 4, tw, 18, 9); ctx.fill();
    ctx.fillStyle = '#ffd899'; ctx.textBaseline = 'middle'; ctx.fillText(txt, padL + 9, 13.5);
    ctx.restore();
  }
  const hasData = model && model.labels && model.labels.length && model.series && model.series.length;
  if (!hasData) {
    ctx.fillStyle = textMuted; ctx.font = '600 13px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const msg = (model && model.errors && model.errors[0]) || opts.emptyText || '连接根系统电子表格后，选择区域并建立实时连接';
    ctx.fillText(msg, cssW / 2, cssH / 2 - 6);
    ctx.font = '500 11px "Segoe UI", sans-serif'; ctx.fillStyle = 'rgba(200,195,230,.55)';
    ctx.fillText('数据源：根系统电子表格 · 实时数据副本', cssW / 2, cssH / 2 + 16);
    canvas._chartGeom = null;
    return null;
  }
  // Transition interpolation
  let m = model;
  if (opts.fromModel && opts.progress !== undefined) m = interpolateModel(opts.fromModel, model, Math.max(0, Math.min(1, opts.progress)));
  const allVals = m.series.flatMap((s) => s.values);
  let minV = Math.min(...allVals, 0), maxV = Math.max(...allVals, 0);
  if (maxV === minV) maxV = minV + 1;
  const nice = niceMax(maxV, minV);
  const lo = nice.lo, hi = nice.hi;
  const yOf = (v) => plotY + plotH - ((v - lo) / (hi - lo)) * plotH;
  const zeroY = yOf(0);
  const baseY = Math.max(plotY, Math.min(plotY + plotH, zeroY));

  // Grid & Y axis
  ctx.save();
  ctx.font = '500 10px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const v = lo + (hi - lo) * (i / ticks);
    const y = yOf(v);
    ctx.strokeStyle = gridColor; ctx.lineWidth = 1;
    if (settings.grid !== false) { ctx.beginPath(); ctx.moveTo(plotX, Math.round(y) + 0.5); ctx.lineTo(plotX + plotW, Math.round(y) + 0.5); ctx.stroke(); }
    ctx.fillStyle = textMuted;
    ctx.fillText(formatValue(v), plotX - 8, y);
  }
  ctx.strokeStyle = 'rgba(230,225,255,.22)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(plotX, baseY + 0.5); ctx.lineTo(plotX + plotW, baseY + 0.5); ctx.stroke();
  // vertical axis
  ctx.beginPath(); ctx.moveTo(plotX + 0.5, plotY); ctx.lineTo(plotX + 0.5, plotY + plotH); ctx.stroke();
  ctx.restore();

  const n = m.labels.length, sN = m.series.length;
  const stepX = plotW / n;
  const chartType = m.chartType || 'bar';
  const hover = opts.hover || null;
  const selected = opts.selected || null;
  const geom = { plotX, plotY, plotW, plotH, stepX, points: [], bars: [], labels: m.labels, n, sN, chartType };
  // X labels
  ctx.save();
  ctx.fillStyle = textMuted; ctx.font = '500 10px "Segoe UI", "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  const maxChars = Math.max(3, Math.floor(stepX / 7.5));
  for (let i = 0; i < n; i++) {
    let lab = String(m.labels[i]);
    if (lab.length > maxChars) lab = lab.slice(0, Math.max(2, maxChars - 1)) + '…';
    const x = plotX + stepX * (i + 0.5);
    if (stepX > 34 || !compact) ctx.fillText(lab, x, plotY + plotH + 10);
    else if (i % 2 === 0) ctx.fillText(lab, x, plotY + plotH + 10);
    geom.points.push({ x, label: m.labels[i] });
  }
  ctx.restore();
  // Hover band
  if (hover && hover.row >= 0 && hover.row < n) {
    const hx = plotX + stepX * hover.row;
    ctx.fillStyle = 'rgba(255,255,255,.055)';
    ctx.fillRect(hx, plotY, stepX, plotH);
  }

  if (chartType === 'bar') {
    const gap = settings.bar_gap ?? 0.26;
    const groupW = stepX * (1 - gap);
    const barGap = sN > 1 ? Math.min(4, groupW * 0.12) : 0;
    const barW = Math.max(2, (groupW - barGap * (sN - 1)) / sN);
    for (let i = 0; i < n; i++) {
      const gx = plotX + stepX * i + (stepX - groupW) / 2;
      for (let s = 0; s < sN; s++) {
        const v = m.series[s].values[i];
        const y = yOf(v);
        const top = Math.min(y, baseY), h = Math.max(1.5, Math.abs(baseY - y));
        const x = gx + s * (barW + barGap);
        const isHover = hover && hover.row === i && (hover.series === s || hover.series === null || hover.series === undefined);
        const isSel = selected && selected.row === i && selected.series === s;
        const grad = ctx.createLinearGradient(0, top, 0, top + h);
        const col = m.series[s].color;
        grad.addColorStop(0, col); grad.addColorStop(1, hexAlpha(col, 0.32));
        ctx.save();
        if (isHover || isSel) { ctx.shadowColor = col; ctx.shadowBlur = 14; }
        ctx.fillStyle = grad;
        roundRect(ctx, x, top, barW, h, Math.min(5, barW / 2.4));
        ctx.fill();
        if (isSel) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6; ctx.stroke(); }
        ctx.restore();
        geom.bars.push({ row: i, series: s, x, y: top, w: barW, h });
        if (settings.show_values !== false && barW >= 19 && n * sN <= 24) {
          ctx.save(); ctx.fillStyle = 'rgba(245,242,255,.86)'; ctx.font = '600 9.5px "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
          ctx.fillText(formatValue(model.series[s].values[i]), x + barW / 2, top - 3);
          ctx.restore();
        }
      }
      geom.points[i].centerX = plotX + stepX * (i + 0.5);
    }
  } else {
    // line chart
    for (let s = 0; s < sN; s++) {
      const col = m.series[s].color;
      const pts = m.series[s].values.map((v, i) => [plotX + stepX * (i + 0.5), yOf(v)]);
      // area fill
      ctx.save();
      const area = ctx.createLinearGradient(0, plotY, 0, plotY + plotH);
      area.addColorStop(0, hexAlpha(col, 0.24)); area.addColorStop(1, hexAlpha(col, 0.01));
      ctx.beginPath(); ctx.moveTo(pts[0][0], baseY);
      for (const p of pts) ctx.lineTo(p[0], p[1]);
      ctx.lineTo(pts[pts.length - 1][0], baseY); ctx.closePath(); ctx.fillStyle = area; ctx.fill();
      // glowing line
      ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
      ctx.strokeStyle = col; ctx.lineWidth = 2.4; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.shadowColor = col; ctx.shadowBlur = 9; ctx.stroke();
      ctx.restore();
      for (let i = 0; i < n; i++) {
        const [x, y] = pts[i];
        const isHover = hover && hover.row === i && (hover.series === s || hover.series === null || hover.series === undefined);
        const isSel = selected && selected.row === i && selected.series === s;
        ctx.save();
        ctx.beginPath(); ctx.arc(x, y, isHover || isSel ? 5.2 : 3.4, 0, Math.PI * 2);
        ctx.fillStyle = '#121329'; ctx.fill(); ctx.lineWidth = isSel ? 2.6 : 2; ctx.strokeStyle = col; ctx.stroke();
        if (isHover || isSel) { ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.strokeStyle = hexAlpha(col, 0.4); ctx.lineWidth = 2; ctx.stroke(); }
        ctx.restore();
        geom.bars.push({ row: i, series: s, x: x - 10, y: y - 10, w: 20, h: 20, px: x, py: y });
        if (settings.show_values !== false && n * sN <= 18) {
          ctx.save(); ctx.fillStyle = 'rgba(245,242,255,.84)'; ctx.font = '600 9.5px "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
          ctx.fillText(formatValue(model.series[s].values[i]), x, y - 8); ctx.restore();
        }
      }
    }
  }
  // Legend
  ctx.save();
  ctx.font = '600 10.5px "Segoe UI", "Microsoft YaHei", sans-serif'; ctx.textBaseline = 'middle';
  let lx = plotX, ly = cssH - 13;
  for (let s = 0; s < sN; s++) {
    const name = m.series[s].name + (sN > 1 && m.series[s].values.length ? '' : '');
    const tw = ctx.measureText(name).width;
    if (lx + tw + 30 > plotX + plotW && ly < cssH - 6) { break; }
    ctx.fillStyle = m.series[s].color; ctx.beginPath(); ctx.arc(lx + 5, ly, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(232,228,248,.86)'; ctx.textAlign = 'left'; ctx.fillText(name, lx + 14, ly + 0.5);
    lx += tw + 34;
  }
  ctx.restore();
  // Hover tooltip
  if (hover && hover.row >= 0 && hover.row < n) {
    const title = String(m.labels[hover.row]);
    ctx.save();
    ctx.font = '600 11px "Segoe UI", "Microsoft YaHei", sans-serif';
    const lines = m.series.map((s) => ({ color: s.color, text: `${s.name}  ${formatValue(s.values[hover.row])}` }));
    let tw = ctx.measureText(title).width;
    for (const l of lines) tw = Math.max(tw, ctx.measureText(l.text).width + 14);
    const bw = tw + 22, bh = 26 + lines.length * 16 + 6;
    let bx = plotX + stepX * (hover.row + 1) + 10;
    if (bx + bw > cssW - 4) bx = plotX + stepX * hover.row - bw - 8;
    let by = plotY + 8;
    ctx.fillStyle = 'rgba(16,15,36,.94)'; ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 1;
    roundRect(ctx, bx, by, bw, bh, 9); ctx.fill(); ctx.stroke();
    ctx.fillStyle = textMain; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(title, bx + 11, by + 8);
    lines.forEach((l, i) => {
      ctx.fillStyle = l.color; ctx.beginPath(); ctx.arc(bx + 15, by + 34 + i * 16, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(235,232,250,.92)'; ctx.fillText(l.text, bx + 24, by + 27 + i * 16);
    });
    ctx.restore();
  }
  // Banner overlay
  if (opts.statusText) {
    ctx.save();
    ctx.font = '600 10.5px "Segoe UI", "Microsoft YaHei", sans-serif';
    const tw = ctx.measureText(opts.statusText).width + 18;
    ctx.fillStyle = 'rgba(18,16,38,.82)'; roundRect(ctx, plotX + plotW - tw, plotY + 4, tw, 20, 10); ctx.fill();
    ctx.fillStyle = opts.statusColor || '#cdc8e8'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(opts.statusText, plotX + plotW - tw + 9, plotY + 14.5);
    ctx.restore();
  }
  canvas._chartGeom = geom;
  return geom;
}

function hexAlpha(hex, a) {
  let h = String(hex || '#61e4ff').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r || 97},${g || 228},${b || 255},${a})`;
}

// Convert a pointer position (CSS px inside canvas) into a chart hit.
export function chartHit(canvas, x, y) {
  const g = canvas && canvas._chartGeom;
  if (!g) return null;
  const { plotX, plotY, plotW, plotH, stepX, n, sN, chartType, bars } = g;
  if (x < plotX || x > plotX + plotW || y < plotY - 6 || y > plotY + plotH + 16) return null;
  const row = Math.max(0, Math.min(n - 1, Math.floor((x - plotX) / stepX)));
  if (chartType === 'line') {
    let best = null, bestD = 26 * 26;
    for (const b of bars || []) {
      if (b.row !== row) continue;
      const dx = x - (b.px ?? b.x + b.w / 2), dy = y - (b.py ?? b.y + b.h / 2);
      const dd = dx * dx + dy * dy;
      if (dd < bestD) { bestD = dd; best = { row: b.row, series: b.series }; }
    }
    return best || { row, series: null };
  }
  const cx = plotX + stepX * row;
  let hitSeries = null;
  for (const b of bars || []) {
    if (b.row !== row) continue;
    if (x >= b.x - 2 && x <= b.x + b.w + 2) { hitSeries = b.series; break; }
  }
  return { row, series: hitSeries };
}
