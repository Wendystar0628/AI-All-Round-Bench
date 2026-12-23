// 观景点切换入口：左下角一枚小标牌（图标 + 编号 + 名称），点开是一排图标；配色、圆角、像素图标与园内标牌一致。
import { ICONS } from '../shared/icons.js';
const C = { main: '#1893e0', accent: '#ffdc33' };
function icon(name, px = 2, a = '#fff', b = C.accent) { const c = document.createElement('canvas'), g = c.getContext('2d'), m = ICONS[name]; c.width = c.height = 16; m.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '.') return; g.fillStyle = ch === 'o' ? b : a; g.fillRect(x, y, 1, 1); })); c.style.cssText = `width:${16 * px}px;height:${16 * px}px;image-rendering:pixelated;display:block`; return c; }
const CSS = `
.vp{position:fixed;left:20px;bottom:20px;z-index:5;font-family:"HarmonyOS Sans SC","MiSans","Microsoft YaHei UI",sans-serif;font-weight:700;color:#1f6fb5;user-select:none;transition:opacity .5s}
.vp.idle{opacity:.72}.vp:hover{opacity:1}
.vp button{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;justify-content:center}
.vp .bar{display:flex;align-items:stretch;height:44px;width:max-content;background:#fff;border:3px solid ${C.main};border-radius:14px;overflow:hidden;box-shadow:0 3px 0 #1272b4,0 6px 16px rgba(20,90,150,.22)}
.vp .ic{width:44px;background:${C.main}}
.vp .cur{padding:0 14px 0 10px;gap:8px;white-space:nowrap;font-size:15px;letter-spacing:.02em}
.vp .no{font-weight:900;font-size:19px;color:${C.main};font-variant-numeric:tabular-nums}
.vp .nav{width:30px;color:${C.main};font-size:0;border-left:2px solid #d8ecfa}
.vp .nav i{width:9px;height:9px;border:solid ${C.main};border-width:0 3px 3px 0;border-radius:1px}
.vp .prev i{transform:translateX(2px) rotate(135deg)}.vp .next i{transform:translateX(-2px) rotate(-45deg)}
.vp .nav:hover,.vp .cur:hover{background:#e6f5ff}
.vp .grid{position:absolute;left:0;bottom:56px;display:grid;grid-template-columns:repeat(6,44px);gap:6px;padding:9px;background:#fff;border:3px solid ${C.main};border-radius:16px;box-shadow:0 3px 0 #1272b4,0 8px 22px rgba(20,90,150,.25);transform-origin:20px 100%;transition:transform .22s cubic-bezier(.3,1.4,.5,1),opacity .16s;}
.vp .grid.off{transform:scale(.6) translateY(16px);opacity:0;pointer-events:none}
.vp .grid button{position:relative;width:44px;height:44px;border-radius:10px;background:${C.main};transition:transform .12s,background .12s}
.vp .grid button:nth-child(4n+2){background:#ffcf24}.vp .grid button:nth-child(4n+3){background:#27c39a}.vp .grid button:nth-child(4n+4){background:#ff8fb8}
.vp .grid button:hover{transform:translateY(-2px)}
.vp .grid button.on{outline:3px solid #ffdc33;outline-offset:1px}.vp .grid button.on:nth-child(4n+2){outline-color:${C.main}}
.vp button:focus-visible{outline:3px solid #ffdc33;outline-offset:1px}
.vp .grid button::after{content:attr(aria-label);position:absolute;left:50%;bottom:calc(100% + 7px);transform:translateX(-50%);padding:4px 9px;border-radius:8px;background:#1f6fb5;color:#fff;font-size:12.5px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .12s}
.vp .grid button:hover::after{opacity:1}`;
export class Switcher {
  constructor(views, onPick) {
    this.v = views; this.i = 0; this.cb = onPick; const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); const mk = (t, c, p) => { const e = document.createElement(t); if (c) e.className = c; p?.append(e); return e; };
    const r = this.root = mk('nav', 'vp', document.body); r.setAttribute('aria-label', '观景点'); this.grid = mk('div', 'grid off', r); this.btn = views.map((v, i) => { const b = mk('button', '', this.grid); b.type = 'button'; b.setAttribute('aria-label', v.name); b.append(icon(v.icon, 2, '#fff', i % 4 === 1 ? '#1893e0' : C.accent)); b.tabIndex = -1; b.onclick = () => { this.pick(i); this.open(false); }; return b; });
    const bar = mk('div', 'bar', r); this.ic = mk('button', 'ic', bar); this.cur = mk('button', 'cur', bar); this.no = mk('span', 'no', this.cur); this.nm = mk('span', '', this.cur); const p = mk('button', 'nav prev', bar), n = mk('button', 'nav next', bar); mk('i', '', p); mk('i', '', n); this.ic.setAttribute('aria-label', '选择观景点'); p.setAttribute('aria-label', '上一个观景点'); n.setAttribute('aria-label', '下一个观景点'); for (const b of [this.ic, this.cur, p, n]) b.type = 'button';
    this.ic.onclick = this.cur.onclick = () => this.open(); p.onclick = () => this.pick(this.i - 1); n.onclick = () => this.pick(this.i + 1);
    addEventListener('keydown', e => { if (this.hidden || e.ctrlKey || e.altKey || e.metaKey) return; if (e.key === 'ArrowRight' || e.key === 'ArrowDown') this.pick(this.i + 1); else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') this.pick(this.i - 1); else if (e.key === 'Home') this.pick(0); else if (e.key === 'Escape') this.open(false); else if (/^[0-9]$/.test(e.key)) this.pick(e.key === '0' ? 9 : +e.key - 1); else return; e.preventDefault(); });
    this.show(0); let idle; const wake = () => { r.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => r.classList.add('idle'), 2600); }; addEventListener('pointermove', wake); wake();
  }
  open(on = this.grid.classList.contains('off')) { this.grid.classList.toggle('off', !on); this.btn.forEach(b => { b.tabIndex = on ? 0 : -1; }); }
  show(i) { this.i = i; const v = this.v[i]; this.ic.replaceChildren(icon(v.icon)); this.no.textContent = String(i + 1).padStart(2, '0'); this.nm.textContent = v.name; this.btn.forEach((b, k) => b.classList.toggle('on', k === i)); }
  pick(i) { i = (i + this.v.length) % this.v.length; if (i === this.i && !this.first) { this.cb(i); return; } this.show(i); this.cb(i); }
  hide(h) { this.hidden = h; this.root.style.display = h ? 'none' : ''; if (h) this.open(false); }
}
