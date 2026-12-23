// 二维绘制列表 → Canvas。命令格式见 system/lib/ui.ns，根系统应用使用同一套格式。
export const UI_FONT = '"Segoe UI Variable Text","Segoe UI","Microsoft YaHei UI","Microsoft YaHei",sans-serif';
export const MONO_FONT = '"Cascadia Mono","Consolas","Microsoft YaHei UI",monospace';

const icons = new Map();
function iconPath(d) {
  let p = icons.get(d);
  if (!p) { p = new Path2D(d); icons.set(d, p); }
  return p;
}

export const fontOf = (size, weight, mono) => (weight || 400) + ' ' + size + 'px ' + (mono ? MONO_FONT : UI_FONT);

function fit(g, text, max) {
  if (max <= 0 || g.measureText(text).width <= max) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (g.measureText(text.slice(0, mid) + '…').width <= max) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo) + '…';
}

function box(g, x, y, w, h, r) {
  g.beginPath();
  const rr = Math.max(0, Math.min(r || 0, Math.abs(w) / 2, Math.abs(h) / 2));
  if (rr > 0) g.roundRect(x, y, w, h, rr);
  else g.rect(x, y, w, h);
}

// three(key, x, y, w, h) 由调用方提供，用来把三维视图画进同一张画布
export function drawList(g, list, three) {
  if (!list) return;
  let depth = 0;
  for (const c of list) {
    switch (c[0]) {
      case 'r': {
        g.fillStyle = c[5];
        if (c[6] > 0) { box(g, c[1], c[2], c[3], c[4], c[6]); g.fill(); } else g.fillRect(c[1], c[2], c[3], c[4]);
        break;
      }
      case 's': {
        const lw = c[7] || 1;
        g.strokeStyle = c[5];
        g.lineWidth = lw;
        box(g, c[1] + lw / 2, c[2] + lw / 2, c[3] - lw, c[4] - lw, c[6]);
        g.stroke();
        break;
      }
      case 'g': {
        const gr = g.createLinearGradient(c[1], c[2], c[7] ? c[1] + c[3] : c[1], c[7] ? c[2] : c[2] + c[4]);
        gr.addColorStop(0, c[5]);
        gr.addColorStop(1, c[6]);
        g.fillStyle = gr;
        box(g, c[1], c[2], c[3], c[4], c[8]);
        g.fill();
        break;
      }
      case 'sh': {
        const [, x, y, w, h, r, blur, color] = c;
        g.save();
        g.beginPath();
        g.rect(x - blur * 3, y - blur * 3, w + blur * 6, h + blur * 6);
        g.roundRect(x, y, w, h, r);
        g.clip('evenodd');
        const k = g.getTransform().a;
        g.shadowColor = color;
        g.shadowBlur = blur * k;
        g.shadowOffsetY = (blur / 3) * k;
        g.fillStyle = '#000';
        box(g, x, y, w, h, r);
        g.fill();
        g.restore();
        break;
      }
      case 't': {
        const [, x, y, text, color, size, weight, align, maxw, mono] = c;
        g.font = fontOf(size, weight, mono);
        g.fillStyle = color;
        g.textAlign = align || 'left';
        g.textBaseline = 'middle';
        g.fillText(fit(g, String(text), maxw || 0), x, y + size * 0.04);
        break;
      }
      case 'l': {
        g.strokeStyle = c[5];
        g.lineWidth = c[6] || 1;
        g.beginPath();
        g.moveTo(c[1], c[2]);
        g.lineTo(c[3], c[4]);
        g.stroke();
        break;
      }
      case 'c': {
        g.beginPath();
        g.arc(c[1], c[2], Math.max(0, c[3]), 0, Math.PI * 2);
        if (c[4]) { g.fillStyle = c[4]; g.fill(); }
        if (c[5]) { g.strokeStyle = c[5]; g.lineWidth = c[6] || 1; g.stroke(); }
        break;
      }
      case 'p': {
        const pts = c[1];
        if (pts.length < 4) break;
        g.beginPath();
        g.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
        if (c[5]) g.closePath();
        if (c[2]) { g.fillStyle = c[2]; g.fill(); }
        if (c[3]) { g.strokeStyle = c[3]; g.lineWidth = c[4] || 1; g.lineJoin = 'round'; g.stroke(); }
        break;
      }
      case 'i': {
        const [, d, x, y, size, color] = c;
        g.save();
        g.translate(x, y);
        g.scale(size / 24, size / 24);
        g.fillStyle = color;
        g.fill(iconPath(d), 'evenodd');
        g.restore();
        break;
      }
      case 'clip':
        g.save();
        g.beginPath();
        g.rect(c[1], c[2], c[3], c[4]);
        g.clip();
        depth++;
        break;
      case 'unclip':
        if (depth > 0) { g.restore(); depth--; }
        break;
      case '3d':
        if (three) three(c[1], c[2], c[3], c[4], c[5]);
        break;
      default:
    }
  }
  while (depth-- > 0) g.restore();
}
