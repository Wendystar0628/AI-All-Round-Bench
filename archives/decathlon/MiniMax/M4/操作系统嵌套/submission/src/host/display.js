/* 显示设备：宿主按程序提交的内容绘制画面。
 * - 每个系统有一块屏幕（screen），显示列表由内核启动的窗口管理程序提交；
 * - surface 是可复用的画布，程序向它提交二维图形或三维场景；
 * - 相同的提交得到相同的画面，设备不推进任何场景状态。
 */
(function (root) {
  'use strict';
  const VM = root.NSVM;

  const FONT = '"Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Noto Sans CJK SC","Segoe UI",sans-serif';
  const MONO = '"Cascadia Mono","Consolas","Microsoft YaHei",monospace';

  function gv(o, k, d) {
    if (o === null || o === undefined) return d;
    if (o instanceof Map) { const v = o.get(k); return v === undefined || v === null ? d : v; }
    const v = o[k];
    return v === undefined || v === null ? d : v;
  }
  function gn(o, k, d) { const v = gv(o, k, d); return typeof v === 'number' ? v : (parseFloat(v) || 0); }

  // ------------------------------------------------------------ 图标（自绘）
  const ICONS = {
    files: { bg: '#f2b33d', fg: '#3b2a12', glyph: 'folder' },
    spreadsheet: { bg: '#2f9e6b', fg: '#ffffff', glyph: 'grid' },
    widgets: { bg: '#5b7cfa', fg: '#ffffff', glyph: 'tiles' },
    editor: { bg: '#3a3f4b', fg: '#8fd3ff', glyph: 'code' },
    browser: { bg: '#2c7be5', fg: '#ffffff', glyph: 'globe' },
    tasks: { bg: '#e05263', fg: '#ffffff', glyph: 'bars' },
    settings: { bg: '#6b7280', fg: '#ffffff', glyph: 'gear' },
    player: { bg: '#7a3ff2', fg: '#ffd23f', glyph: 'play' },
    charts: { bg: '#12a594', fg: '#ffffff', glyph: 'chart' },
    systems: { bg: '#8b5cf6', fg: '#ffffff', glyph: 'tree' },
    projection: { bg: '#0ea5e9', fg: '#ffffff', glyph: 'cast' },
    file: { bg: '#94a3b8', fg: '#ffffff', glyph: 'doc' },
    folder: { bg: '#f2b33d', fg: '#3b2a12', glyph: 'folder' },
    kernel: { bg: '#111827', fg: '#ffd23f', glyph: 'chip' },
    trash: { bg: '#64748b', fg: '#ffffff', glyph: 'trash' },
    run: { bg: '#16a34a', fg: '#ffffff', glyph: 'play' }
  };

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawGlyph(ctx, glyph, x, y, s, fg) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = fg; ctx.fillStyle = fg;
    ctx.lineWidth = Math.max(1.2, s * 0.07);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const u = s / 24;
    switch (glyph) {
      case 'folder':
        ctx.beginPath();
        ctx.moveTo(3 * u, 7 * u); ctx.lineTo(9 * u, 7 * u); ctx.lineTo(11 * u, 9.5 * u);
        ctx.lineTo(21 * u, 9.5 * u); ctx.lineTo(21 * u, 19 * u); ctx.lineTo(3 * u, 19 * u); ctx.closePath();
        ctx.fill(); break;
      case 'grid':
        ctx.strokeRect(4 * u, 4 * u, 16 * u, 16 * u);
        ctx.beginPath(); ctx.moveTo(4 * u, 9.5 * u); ctx.lineTo(20 * u, 9.5 * u);
        ctx.moveTo(4 * u, 14.5 * u); ctx.lineTo(20 * u, 14.5 * u);
        ctx.moveTo(10 * u, 4 * u); ctx.lineTo(10 * u, 20 * u); ctx.stroke(); break;
      case 'tiles':
        for (const [a, b] of [[4, 4], [13.5, 4], [4, 13.5], [13.5, 13.5]]) {
          roundRect(ctx, a * u, b * u, 6.5 * u, 6.5 * u, 1.5 * u); ctx.fill();
        }
        break;
      case 'code':
        ctx.beginPath(); ctx.moveTo(9 * u, 7 * u); ctx.lineTo(4 * u, 12 * u); ctx.lineTo(9 * u, 17 * u);
        ctx.moveTo(15 * u, 7 * u); ctx.lineTo(20 * u, 12 * u); ctx.lineTo(15 * u, 17 * u); ctx.stroke(); break;
      case 'globe':
        ctx.beginPath(); ctx.arc(12 * u, 12 * u, 8 * u, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(12 * u, 12 * u, 3.6 * u, 8 * u, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(4 * u, 12 * u); ctx.lineTo(20 * u, 12 * u); ctx.stroke(); break;
      case 'bars':
        for (let i = 0; i < 3; i++) { ctx.fillRect((5 + i * 5.5) * u, (18 - (6 + i * 4)) * u, 3.4 * u, (6 + i * 4) * u); }
        break;
      case 'gear':
        ctx.beginPath(); ctx.arc(12 * u, 12 * u, 3.2 * u, 0, Math.PI * 2); ctx.stroke();
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4;
          ctx.beginPath(); ctx.moveTo(12 * u + Math.cos(a) * 5.4 * u, 12 * u + Math.sin(a) * 5.4 * u);
          ctx.lineTo(12 * u + Math.cos(a) * 8.4 * u, 12 * u + Math.sin(a) * 8.4 * u); ctx.stroke();
        }
        break;
      case 'play':
        ctx.beginPath(); ctx.moveTo(8 * u, 5.5 * u); ctx.lineTo(19 * u, 12 * u); ctx.lineTo(8 * u, 18.5 * u); ctx.closePath(); ctx.fill(); break;
      case 'chart':
        ctx.beginPath(); ctx.moveTo(4 * u, 19 * u); ctx.lineTo(20 * u, 19 * u);
        ctx.moveTo(6 * u, 19 * u); ctx.lineTo(6 * u, 9 * u);
        ctx.moveTo(6 * u, 15 * u); ctx.lineTo(11 * u, 11 * u); ctx.lineTo(15 * u, 14 * u); ctx.lineTo(20 * u, 6 * u); ctx.stroke(); break;
      case 'tree':
        ctx.strokeRect(9 * u, 3.5 * u, 6 * u, 5 * u);
        ctx.strokeRect(3 * u, 15 * u, 6 * u, 5 * u);
        ctx.strokeRect(15 * u, 15 * u, 6 * u, 5 * u);
        ctx.beginPath(); ctx.moveTo(12 * u, 8.5 * u); ctx.lineTo(12 * u, 12 * u);
        ctx.moveTo(6 * u, 15 * u); ctx.lineTo(6 * u, 12 * u); ctx.lineTo(18 * u, 12 * u); ctx.lineTo(18 * u, 15 * u); ctx.stroke(); break;
      case 'cast':
        ctx.strokeRect(3.5 * u, 5 * u, 17 * u, 12 * u);
        ctx.beginPath(); ctx.arc(8 * u, 15 * u, 2.4 * u, -Math.PI / 2, 0); ctx.stroke();
        ctx.beginPath(); ctx.arc(8 * u, 15 * u, 5.4 * u, -Math.PI / 2, 0); ctx.stroke(); break;
      case 'doc':
        ctx.beginPath(); ctx.moveTo(6 * u, 3.5 * u); ctx.lineTo(14 * u, 3.5 * u); ctx.lineTo(18.5 * u, 8 * u);
        ctx.lineTo(18.5 * u, 20.5 * u); ctx.lineTo(6 * u, 20.5 * u); ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(9 * u, 12 * u); ctx.lineTo(16 * u, 12 * u); ctx.moveTo(9 * u, 15.5 * u); ctx.lineTo(16 * u, 15.5 * u); ctx.stroke(); break;
      case 'chip':
        ctx.strokeRect(6.5 * u, 6.5 * u, 11 * u, 11 * u);
        for (let i = 0; i < 3; i++) {
          ctx.beginPath(); ctx.moveTo((8.5 + i * 3.5) * u, 3.5 * u); ctx.lineTo((8.5 + i * 3.5) * u, 6.5 * u);
          ctx.moveTo((8.5 + i * 3.5) * u, 17.5 * u); ctx.lineTo((8.5 + i * 3.5) * u, 20.5 * u);
          ctx.moveTo(3.5 * u, (8.5 + i * 3.5) * u); ctx.lineTo(6.5 * u, (8.5 + i * 3.5) * u);
          ctx.moveTo(17.5 * u, (8.5 + i * 3.5) * u); ctx.lineTo(20.5 * u, (8.5 + i * 3.5) * u); ctx.stroke();
        }
        break;
      case 'trash':
        ctx.strokeRect(6.5 * u, 7 * u, 11 * u, 13 * u);
        ctx.beginPath(); ctx.moveTo(4 * u, 7 * u); ctx.lineTo(20 * u, 7 * u);
        ctx.moveTo(10 * u, 4.5 * u); ctx.lineTo(14 * u, 4.5 * u); ctx.stroke(); break;
      default:
        ctx.beginPath(); ctx.arc(12 * u, 12 * u, 6 * u, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawIcon(ctx, name, x, y, s) {
    const ic = ICONS[name] || ICONS.file;
    ctx.save();
    roundRect(ctx, x, y, s, s, s * 0.24);
    const g = ctx.createLinearGradient(x, y, x, y + s);
    g.addColorStop(0, ic.bg);
    g.addColorStop(1, shade(ic.bg, -0.18));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = Math.max(1, s * 0.03);
    ctx.stroke();
    drawGlyph(ctx, ic.glyph, x + s * 0.14, y + s * 0.14, s * 0.72, ic.fg);
    ctx.restore();
  }

  function shade(hex, amt) {
    if (typeof hex !== 'string' || hex[0] !== '#') return hex;
    let h = hex.slice(1);
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h, 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const f = (v) => Math.max(0, Math.min(255, Math.round(v + 255 * amt)));
    return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
  }

  // ------------------------------------------------------------ 文本度量
  const measureCtx = (typeof document !== 'undefined') ? document.createElement('canvas').getContext('2d') : null;
  function measure(text, size, bold, mono) {
    if (!measureCtx) return String(text).length * size * 0.6;
    measureCtx.font = (bold ? 'bold ' : '') + size + 'px ' + (mono ? MONO : FONT);
    return measureCtx.measureText(String(text)).width;
  }

  // ------------------------------------------------------------ 绘制显示列表
  function drawOps(ctx, ops, m, host) {
    if (!ops || !ops.length) return;
    let clipStack = 0;
    for (let i = 0; i < ops.length; i++) {
      const o = ops[i];
      if (!o) continue;
      const op = gv(o, 'op', '');
      switch (op) {
        case 'rect': {
          const x = gn(o, 'x'), y = gn(o, 'y'), w = gn(o, 'w'), h = gn(o, 'h');
          const r = gn(o, 'radius', 0);
          const col = gv(o, 'color', '#000');
          const a = gv(o, 'alpha', 1);
          if (a !== 1) ctx.globalAlpha = a;
          ctx.fillStyle = col;
          if (r > 0) { roundRect(ctx, x, y, w, h, r); ctx.fill(); } else ctx.fillRect(x, y, w, h);
          if (a !== 1) ctx.globalAlpha = 1;
          const stroke = gv(o, 'stroke', null);
          if (stroke) {
            ctx.strokeStyle = stroke; ctx.lineWidth = gn(o, 'lw', 1);
            if (r > 0) { roundRect(ctx, x, y, w, h, r); ctx.stroke(); } else ctx.strokeRect(x, y, w, h);
          }
          break;
        }
        case 'gradient': {
          const x = gn(o, 'x'), y = gn(o, 'y'), w = gn(o, 'w'), h = gn(o, 'h');
          const c1 = gv(o, 'c1', '#000'), c2 = gv(o, 'c2', '#fff');
          const dir = gv(o, 'dir', 'v');
          const g = dir === 'h' ? ctx.createLinearGradient(x, y, x + w, y) : ctx.createLinearGradient(x, y, x, y + h);
          g.addColorStop(0, c1); g.addColorStop(1, c2);
          ctx.fillStyle = g;
          const r = gn(o, 'radius', 0);
          if (r > 0) { roundRect(ctx, x, y, w, h, r); ctx.fill(); } else ctx.fillRect(x, y, w, h);
          break;
        }
        case 'text': {
          const size = gn(o, 'size', 13);
          const bold = gv(o, 'bold', false) ? true : false;
          ctx.font = (bold ? 'bold ' : '') + size + 'px ' + (gv(o, 'mono', false) ? MONO : FONT);
          ctx.fillStyle = gv(o, 'color', '#000');
          ctx.textBaseline = gv(o, 'baseline', 'middle');
          let x = gn(o, 'x');
          const align = gv(o, 'align', 'left');
          if (align !== 'left') {
            const w = ctx.measureText(String(gv(o, 'text', ''))).width;
            if (align === 'center') x -= w / 2; else x -= w;
          }
          const a = gv(o, 'alpha', 1);
          if (a !== 1) ctx.globalAlpha = a;
          ctx.fillText(String(gv(o, 'text', '')), x, gn(o, 'y'));
          if (a !== 1) ctx.globalAlpha = 1;
          break;
        }
        case 'line': {
          ctx.strokeStyle = gv(o, 'color', '#000');
          ctx.lineWidth = gn(o, 'w', 1);
          ctx.beginPath();
          ctx.moveTo(gn(o, 'x1'), gn(o, 'y1'));
          ctx.lineTo(gn(o, 'x2'), gn(o, 'y2'));
          ctx.stroke();
          break;
        }
        case 'circle': {
          ctx.fillStyle = gv(o, 'color', '#000');
          ctx.beginPath();
          ctx.arc(gn(o, 'x'), gn(o, 'y'), gn(o, 'r', 1), 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'poly': {
          const pts = gv(o, 'points', null);
          if (!pts || !pts.length) break;
          ctx.beginPath();
          for (let k = 0; k < pts.length; k++) {
            const px = gn(pts[k], 'x'), py = gn(pts[k], 'y');
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          const fill = gv(o, 'color', null);
          if (fill) { ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
          const stroke = gv(o, 'stroke', null);
          if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = gn(o, 'lw', 1.5); ctx.stroke(); }
          break;
        }
        case 'icon': drawIcon(ctx, gv(o, 'name', 'file'), gn(o, 'x'), gn(o, 'y'), gn(o, 'size', 32)); break;
        case 'clip': {
          ctx.save();
          ctx.beginPath();
          ctx.rect(gn(o, 'x'), gn(o, 'y'), gn(o, 'w'), gn(o, 'h'));
          ctx.clip();
          clipStack++;
          break;
        }
        case 'unclip': if (clipStack > 0) { ctx.restore(); clipStack--; } break;
        case 'blit': {
          const sid = gn(o, 'surface', -1);
          const s = m.surfaces.get(sid);
          if (!s || !s.canvas) break;
          const x = gn(o, 'x'), y = gn(o, 'y');
          const w = gn(o, 'w', s.w), h = gn(o, 'h', s.h);
          const a = gv(o, 'alpha', 1);
          if (a !== 1) ctx.globalAlpha = a;
          try { ctx.drawImage(s.canvas, x, y, w, h); } catch (e) { }
          if (a !== 1) ctx.globalAlpha = 1;
          break;
        }
        case 'subscreen': {
          const cid = gv(o, 'sys', '');
          const c = VM.Host.machines.get(cid);
          if (!c || !c.screen.canvas) break;
          try { ctx.drawImage(c.screen.canvas, gn(o, 'x'), gn(o, 'y'), gn(o, 'w', c.screen.w), gn(o, 'h', c.screen.h)); } catch (e) { }
          break;
        }
        case 'wallpaper': {
          const x = gn(o, 'x'), y = gn(o, 'y'), w = gn(o, 'w'), h = gn(o, 'h');
          drawWallpaper(ctx, x, y, w, h, gv(o, 'seed', 1), gv(o, 'style', 'dusk'));
          break;
        }
      }
    }
    while (clipStack > 0) { ctx.restore(); clipStack--; }
  }

  // 程序化壁纸：每个系统按种子得到不同的画面
  function drawWallpaper(ctx, x, y, w, h, seed, style) {
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const pal = style === 'dawn'
      ? ['#1b2a4a', '#3b4f86', '#8f6aa8', '#f2a65a']
      : style === 'teal'
        ? ['#06202a', '#0d4a52', '#14807a', '#8fd6b4']
        : ['#1a1033', '#3b1f63', '#7a3ff2', '#f2b33d'];
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, pal[0]); g.addColorStop(0.55, pal[1]); g.addColorStop(1, pal[2]);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    // 太阳/月亮
    let s = (seed * 9301 + 49297) % 233280;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const sx = x + w * (0.62 + rnd() * 0.2), sy = y + h * (0.22 + rnd() * 0.12);
    const rg = ctx.createRadialGradient(sx, sy, 0, sx, sy, h * 0.42);
    rg.addColorStop(0, pal[3]); rg.addColorStop(0.18, pal[3] + '88'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x, y, w, h);
    // 远山
    for (let layer = 0; layer < 3; layer++) {
      const base = y + h * (0.58 + layer * 0.12);
      const amp = h * (0.16 - layer * 0.03);
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      let px = x;
      ctx.lineTo(x, base);
      const step = w / 26;
      for (let i = 0; i <= 26; i++) {
        px = x + i * step;
        const yy = base - Math.abs(Math.sin(i * (0.7 + layer * 0.31) + seed * (0.13 + layer * 0.07))) * amp * (0.6 + rnd() * 0.5);
        ctx.lineTo(px, yy);
      }
      ctx.lineTo(x + w, y + h);
      ctx.closePath();
      const shadeAmt = 0.35 + layer * 0.18;
      ctx.fillStyle = shade(pal[1], -shadeAmt);
      ctx.globalAlpha = 0.75;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // 水面反光
    const wg = ctx.createLinearGradient(x, y + h * 0.8, x, y + h);
    wg.addColorStop(0, 'rgba(255,255,255,0)'); wg.addColorStop(1, 'rgba(255,255,255,0.10)');
    ctx.fillStyle = wg;
    ctx.fillRect(x, y + h * 0.8, w, h * 0.2);
    ctx.restore();
  }

  // ------------------------------------------------------------ 表面与屏幕
  function ensureCanvas(s, w, h) {
    if (!s.canvas) {
      s.canvas = document.createElement('canvas');
      s.rev = -1;
    }
    if (s.canvas.width !== w || s.canvas.height !== h) {
      s.canvas.width = Math.max(1, w); s.canvas.height = Math.max(1, h);
      s.rev = -1;
    }
  }

  const Display = {
    FONT: FONT, MONO: MONO, measure: measure, drawIcon: drawIcon, drawOps: drawOps, gv: gv, gn: gn, roundRect: roundRect, shade: shade,
    scene3d: null,   // 由 scene3d.js 注入
    rendered: 0,

    // 渲染一个 surface 的内容（按版本缓存）
    renderSurface(m, s) {
      const w = Math.max(1, s.w | 0), h = Math.max(1, s.h | 0);
      ensureCanvas(s, w, h);
      if (s.kind === '3d') {
        if (Display.scene3d) Display.scene3d.render(m, s);
        s.renderedRev = s.rev;
        return;
      }
      if (s.renderedRev === s.rev && s.renderedW === w && s.renderedH === h) return;
      const ctx = s.canvas.getContext('2d');
      ctx.clearRect(0, 0, w, h);
      drawOps(ctx, s.ops, m, Display);
      s.renderedRev = s.rev; s.renderedW = w; s.renderedH = h;
    },

    // 渲染一块屏幕
    renderScreen(m) {
      const sc = m.screen;
      if (!sc.canvas) return;
      const w = Math.max(1, sc.w | 0), h = Math.max(1, sc.h | 0);
      if (sc.canvas.width !== w || sc.canvas.height !== h) {
        sc.canvas.width = w; sc.canvas.height = h;
        sc.force = true;
      }
      // 先保证被引用的表面已渲染
      const ops = sc.ops;
      for (let i = 0; i < ops.length; i++) {
        const o = ops[i];
        const op = gv(o, 'op', '');
        if (op === 'blit') {
          const s = m.surfaces.get(gn(o, 'surface', -1));
          if (s) Display.renderSurface(m, s);
        } else if (op === 'subscreen') {
          const c = VM.Host.machines.get(gv(o, 'sys', ''));
          if (c && c.screen.canvas) Display.renderScreen(c);
        }
      }
      const ctx = sc.canvas.getContext('2d');
      ctx.clearRect(0, 0, w, h);
      drawOps(ctx, ops, m, Display);
      Display.rendered++;
    },

    // 屏幕画布由宿主创建并挂到页面上
    attach(m, canvas) { m.screen.canvas = canvas; },

    // 把一块 surface 绑定到页面上的画布（投送窗口、程序输出窗口）
    bindSurface(m, sid, canvas) {
      const s = m.surfaces.get(sid);
      if (!s) return false;
      s.canvas = canvas;
      s.bound = true;
      s.renderedRev = -1;
      return true;
    },
    // 把一块屏幕绑定到页面上的画布（子系统窗口）
    bindScreen(m, canvas) {
      m.screen.canvas = canvas;
      m.screen.force = true;
      return true;
    },

    // -------------------------------------------------------- 无障碍/自动化覆盖层
    // 画布绘制的界面没有 DOM 控件，这里按提交内容生成等价的可访问元素，
    // 供自动化工具通过 data-testid 定位；真实鼠标事件仍然落到画布上。
    buildA11y(m, host) {
      const overlay = m.screen.overlay;
      if (!overlay) return;
      const sig = m.screen.rev + ':' + m.screen.ops.length + ':' + (m.screen.w) + 'x' + (m.screen.h);
      if (m.screen.a11ySig === sig) return;
      m.screen.a11ySig = sig;
      const ops = m.screen.ops;
      const frag = document.createDocumentFragment();
      const mk = (tag, attrs, text) => {
        const el = document.createElement(tag);
        for (const k of Object.keys(attrs)) if (attrs[k] !== undefined && attrs[k] !== null) el.setAttribute(k, attrs[k]);
        if (text) el.textContent = text;
        return el;
      };
      let curWin = null;
      let curRect = null;
      const winList = [];
      const screenX = overlay._sx || 0, screenY = overlay._sy || 0;
      const addCtl = (o, ox, oy, wid, app) => {
        const tid = gv(o, 'tid', null);
        if (!tid) return;
        let x = gn(o, 'x'), y = gn(o, 'y'), w = gn(o, 'w', 0), h = gn(o, 'h', 0);
        if (gv(o, 'op', '') === 'icon') { w = gn(o, 'size', 32); h = w; }
        if (!w) w = Math.max(24, measure(String(gv(o, 'text', '')), gn(o, 'size', 13), gv(o, 'bold', false)));
        if (!h) h = Math.max(16, gn(o, 'size', 13) + 6);
        const name = gv(o, 'name2', null) || gv(o, 'name', null) || tid;
        const el = mk('div', {
          'data-testid': tid, 'data-system-id': m.id, 'data-window-id': wid || undefined,
          'data-app-id': app || undefined, 'data-target-system-id': gv(o, 'target', undefined),
          'data-value': gv(o, 'value', undefined), 'data-file-path': gv(o, 'path', undefined),
          'data-cell-address': gv(o, 'addr', undefined), 'data-tab-id': gv(o, 'tab', undefined),
          role: 'button', 'aria-label': String(name), title: String(name), class: 'a11y-ctl'
        }, String(name));
        el.style.cssText = 'position:absolute;left:' + (x + ox) + 'px;top:' + (y + oy) + 'px;width:' + w + 'px;height:' + h + 'px;';
        const cx = x + ox + w / 2, cy = y + oy + h / 2;
        // 桌面图标需要双击激活：自动化点击等价于一次双击
        const dbl = (tid === 'desktop-icon');
        el.addEventListener('click', () => { host.injectClick(m, cx, cy, dbl); });
        frag.appendChild(el);
      };
      for (let i = 0; i < ops.length; i++) {
        const o = ops[i];
        const op = gv(o, 'op', '');
        if (op === 'a11y') {
          const kind = gv(o, 'kind', '');
          const x = gn(o, 'x'), y = gn(o, 'y'), w = gn(o, 'w', m.screen.w), h = gn(o, 'h', m.screen.h);
          if (kind === 'desktop') {
            curWin = null;
            const el = mk('div', { 'data-testid': 'os-desktop', 'data-system-id': m.id, class: 'a11y-desktop' }, m.name);
            el.style.cssText = 'position:absolute;left:0;top:0;width:' + m.screen.w + 'px;height:' + m.screen.h + 'px;';
            frag.appendChild(el);
            curWin = el;
            curRect = { x: 0, y: 0 };
          } else if (kind === 'window') {
            winList.push({
              wid: gv(o, 'wid'), app: gv(o, 'app'), title: gv(o, 'title'), state: gv(o, 'state'),
              sys: gv(o, 'sys'), srcsys: gv(o, 'srcsys'), srcwid: gv(o, 'srcwid'), srcapp: gv(o, 'srcapp'),
              x: x, y: y, w: w, h: h
            });
            const el = mk('div', {
              'data-testid': 'app-window', 'data-system-id': m.id, 'data-window-id': gv(o, 'wid'),
              'data-app-id': gv(o, 'app'), 'data-source-system-id': gv(o, 'srcsys'), 'data-source-window-id': gv(o, 'srcwid'),
              'data-source-app-id': gv(o, 'srcapp'), 'data-state': gv(o, 'state'), 'data-title': gv(o, 'title'), class: 'a11y-window'
            }, String(gv(o, 'title', '')));
            el.style.cssText = 'position:absolute;left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px;';
            frag.appendChild(el);
            curWin = el;
            curRect = { x: x, y: y };
          } else {
            curWin = null;
            const tid = kind === 'startmenu' ? 'start-menu' : (kind === 'notifications' ? 'widget-notifications' : (kind === 'dialog' ? 'dialog' : 'context-menu'));
            const el = mk('div', { 'data-testid': tid, 'data-system-id': m.id, class: 'a11y-panel' });
            el.style.cssText = 'position:absolute;left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px;';
            frag.appendChild(el);
            curWin = el;
            curRect = { x: x, y: y };
          }
          continue;
        }
        if (op === 'blit') {
          // 表面内的控件：按 blit 的位置换算到屏幕坐标
          const sid = gn(o, 'surface', -1);
          const s = m.surfaces.get(sid);
          const bx = gn(o, 'x'), by = gn(o, 'y'), bw = gn(o, 'w', s ? s.w : 0), bh = gn(o, 'h', s ? s.h : 0);
          const wid = gv(o, 'wid', undefined), app = gv(o, 'app', undefined);
          if (s && s.ops && s.ops.length) {
            const kx = s.w ? bw / s.w : 1, ky = s.h ? bh / s.h : 1;
            for (let j = 0; j < s.ops.length; j++) {
              const so = s.ops[j];
              if (!gv(so, 'tid', null)) continue;
              const saveCur = curWin;
              curWin = null;
              const px = bx + gn(so, 'x') * kx, py = by + gn(so, 'y') * ky;
              const pw = (gn(so, 'w', 0) || 40) * kx, ph = (gn(so, 'h', 0) || 20) * ky;
              const name = gv(so, 'name2', null) || gv(so, 'name', null) || gv(so, 'tid');
              const el = mk('div', {
                'data-testid': gv(so, 'tid'), 'data-system-id': m.id, 'data-window-id': wid,
                'data-app-id': app, 'data-target-system-id': gv(so, 'target', undefined),
                'data-value': gv(so, 'value', undefined), 'data-file-path': gv(so, 'path', undefined),
                'data-cell-address': gv(so, 'addr', undefined), 'data-tab-id': gv(so, 'tab', undefined),
                role: 'button', 'aria-label': String(name), title: String(name), class: 'a11y-ctl'
              }, String(name));
              el.style.cssText = 'position:absolute;left:' + px + 'px;top:' + py + 'px;width:' + pw + 'px;height:' + ph + 'px;';
              const cx = px + pw / 2, cy = py + ph / 2;
              el.addEventListener('click', () => { host.injectClick(m, cx, cy); });
              frag.appendChild(el);
            }
          }
          continue;
        }
        if (gv(o, 'tid', null)) addCtl(o, 0, 0, gv(o, 'wid', undefined), gv(o, 'app', undefined));
      }
      m.screen.winList = winList;
      overlay.textContent = '';
      overlay.appendChild(frag);
    }
  };

  root.NSDisplay = Display;
  if (typeof module !== 'undefined' && module.exports) module.exports = Display;
})(typeof window !== 'undefined' ? window : globalThis);
