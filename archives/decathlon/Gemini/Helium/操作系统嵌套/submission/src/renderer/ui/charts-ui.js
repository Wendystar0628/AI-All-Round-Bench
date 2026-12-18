// Chart Workbench SVG Display Device (shared by source window & projection windows!)
// Pure view layer: renders exact draw data submitted by subsystem's chart_render.sys process.
// Sends ALL user actions (connect, disconnect, chart type, hover, select) through kernel message queues.

export function renderChartSvg(container, data, handlers) {
  if (!container) return;
  const items = (data && data.items) || [];
  const series = (data && data.series) || [];
  const chartType = (data && data.chartType) || 'bar';
  const rawMax = data && data.maxVal != null ? Number(data.maxVal) : 100;
  const minVal = data && data.minVal != null ? Number(data.minVal) : 0;
  const maxVal = rawMax > minVal ? rawMax : minVal + 1;
  const span = Math.max(0.01, maxVal - minVal);
  const hoverIdx = data && data.hoverIndex != null ? data.hoverIndex : -1;
  const selectIdx = data && data.selectIndex != null ? data.selectIndex : -1;

  if (!items.length || !series.length) {
    container.innerHTML = `<div style="flex:1;display:flex;align-items:center;justify-content:center;color:#64748B;font-size:12.5px;flex-direction:column;gap:6px">
      <div>暂无图表数据</div>
      <div style="font-size:11px;color:#94A3B8">选择根系统工作簿与区域后点击“连接”</div>
    </div>`;
    return;
  }

  const W = 620;
  const H = 310;
  const padL = 54;
  const padR = 24;
  const padT = 36;
  const padB = 54;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const yOf = (v) => padT + plotH - ((v - minVal) / span) * plotH;

  let svg = `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">`;
  // Title
  const title = (data && data.title) || '实时图表';
  svg += `<text x="${padL}" y="20" font-size="13" font-weight="700" fill="#0F172A">${esc(title)}</text>`;

  // Legend
  let lx = W - padR;
  for (let i = series.length - 1; i >= 0; i--) {
    const s = series[i];
    const lbl = String(s.name || s.col || '');
    let textW = 0;
    for (let ci = 0; ci < lbl.length; ci++) textW += lbl.charCodeAt(ci) > 127 ? 11.8 : 6.8;
    lx -= Math.ceil(textW) + 20;
    svg += `<rect x="${lx}" y="10" width="11" height="11" rx="2.5" fill="${s.color || '#3B6CF6'}"/>`;
    svg += `<text x="${lx + 15}" y="19.5" font-size="11" fill="#334155">${esc(lbl)}</text>`;
    lx -= 12;
  }

  // Horizontal grid lines & Y axis labels
  const ticks = 5;
  const tickYs = [];
  for (let t = 0; t <= ticks; t++) {
    const v = minVal + (span * t) / ticks;
    const y = yOf(v);
    tickYs.push(y);
    svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${t === 0 ? '#94A3B8' : '#E2E8F0'}" stroke-width="1"/>`;
    svg += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="#64748B">${span < 10 ? formatVal(v) : Math.round(v)}</text>`;
  }
  if (minVal < 0 && maxVal > 0) {
    const zy = yOf(0);
    svg += `<line x1="${padL}" y1="${zy}" x2="${W - padR}" y2="${zy}" stroke="#64748B" stroke-width="1" stroke-dasharray="4 3" opacity="0.7"/>`;
    if (tickYs.every((ty) => Math.abs(ty - zy) > 14)) {
      svg += `<text x="${padL - 8}" y="${zy + 4}" text-anchor="end" font-size="10" font-weight="600" fill="#475569">0</text>`;
    }
  }

  const groupW = plotW / items.length;
  if (chartType === 'bar') {
    const barGap = 4;
    const innerW = Math.max(12, groupW * 0.68);
    const barW = Math.max(8, (innerW - barGap * (series.length - 1)) / series.length);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const gx = padL + i * groupW + (groupW - innerW) / 2;
      const isHi = i === hoverIdx || i === selectIdx;
      if (isHi) {
        svg += `<rect x="${padL + i * groupW + 3}" y="${padT}" width="${groupW - 6}" height="${plotH}" rx="4" fill="rgba(59,108,246,0.08)"/>`;
      }
      for (let si = 0; si < it.values.length; si++) {
        const valObj = it.values[si];
        const yVal = yOf(valObj.value);
        const y0 = yOf(0);
        const h = Math.max(2, Math.abs(y0 - yVal));
        const top = Math.min(yVal, y0);
        const bx = gx + si * (barW + barGap);
        svg += `<rect class="chart-hit" data-idx="${i}" x="${bx}" y="${top}" width="${barW}" height="${h}" rx="3" fill="${valObj.color || '#3B6CF6'}" opacity="${isHi ? 1 : 0.9}" style="cursor:pointer"/>`;
        const lblY = valObj.value < 0
          ? (top + h + 13 <= padT + plotH - 2 ? top + h + 12 : top - 5)
          : top - 5;
        svg += `<text x="${bx + barW / 2}" y="${lblY}" text-anchor="middle" font-size="10" font-weight="600" fill="#1E293B">${formatVal(valObj.value)}</text>`;
      }
      svg += `<text x="${padL + i * groupW + groupW / 2}" y="${padT + plotH + 18}" text-anchor="middle" font-size="11" fill="#334155" font-weight="${isHi ? '700' : '500'}">${esc(it.label)}</text>`;
    }
  } else {
    // Line chart
    for (let si = 0; si < series.length; si++) {
      const pts = [];
      for (let i = 0; i < items.length; i++) {
        const valObj = items[i].values[si];
        if (!valObj) continue;
        const px = padL + i * groupW + groupW / 2;
        const py = yOf(valObj.value);
        pts.push({ px, py, val: valObj.value, color: valObj.color || '#3B6CF6', i });
      }
      if (pts.length > 1) {
        const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.px.toFixed(1)} ${p.py.toFixed(1)}`).join(' ');
        // Subtle area fill clamped strictly within plot bounds
        const baseY = Math.min(padT + plotH, Math.max(padT, yOf(0)));
        const areaD = `${d} L ${pts[pts.length - 1].px.toFixed(1)} ${baseY.toFixed(1)} L ${pts[0].px.toFixed(1)} ${baseY.toFixed(1)} Z`;
        svg += `<path d="${areaD}" fill="${series[si].color || '#3B6CF6'}" opacity="0.10"/>`;
        svg += `<path d="${d}" fill="none" stroke="${series[si].color || '#3B6CF6'}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`;
      }
      for (const p of pts) {
        const isHi = p.i === hoverIdx || p.i === selectIdx;
        svg += `<circle class="chart-hit" data-idx="${p.i}" cx="${p.px}" cy="${p.py}" r="${isHi ? 6.5 : 4.5}" fill="#FFFFFF" stroke="${p.color}" stroke-width="2.5" style="cursor:pointer"/>`;
        const lblY = p.val < 0
          ? (p.py + 18 <= padT + plotH - 3 ? p.py + 16 : p.py - 10)
          : p.py - 10;
        svg += `<text x="${p.px}" y="${lblY}" text-anchor="middle" font-size="10" font-weight="600" fill="#1E293B">${formatVal(p.val)}</text>`;
      }
    }
    for (let i = 0; i < items.length; i++) {
      const isHi = i === hoverIdx || i === selectIdx;
      svg += `<text x="${padL + i * groupW + groupW / 2}" y="${padT + plotH + 18}" text-anchor="middle" font-size="11" fill="#334155" font-weight="${isHi ? '700' : '500'}">${esc(items[i].label)}</text>`;
    }
  }

  // Axis footer hint
  const ver = data && data.version ? `v${data.version}` : '—';
  svg += `<text x="${W - padR}" y="${H - 12}" text-anchor="end" font-size="10" fill="#94A3B8">版本 ${ver} · 点击数据点可高亮选中</text>`;
  svg += `</svg>`;

  let tipHtml = '';
  const activeIdx = hoverIdx >= 0 ? hoverIdx : selectIdx;
  if (activeIdx >= 0 && items[activeIdx]) {
    const it = items[activeIdx];
    const parts = it.values.map((v) => `${v.name}: ${formatVal(v.value)}`).join(' · ');
    tipHtml = `<div class="chart-tooltip"><strong>${esc(it.label)}</strong> · ${esc(parts)}</div>`;
  }

  container.innerHTML = svg + tipHtml;
  container.querySelectorAll('.chart-hit').forEach((el) => {
    const idx = Number(el.getAttribute('data-idx'));
    el.addEventListener('mouseenter', () => handlers && handlers.onHover && handlers.onHover(idx));
    el.addEventListener('mouseleave', () => handlers && handlers.onHover && handlers.onHover(-1));
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      handlers && handlers.onSelect && handlers.onSelect(idx);
    });
  });
}

function formatVal(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '0';
  return Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1);
}

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
