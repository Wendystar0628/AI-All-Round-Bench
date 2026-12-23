// 观景点切换条：左下角一排刻度，上方是当前（或指向）的名称
import { VIEWS } from './rig.js';

const KEYS = '1234567890-';
export function createNav(rig) {
  const nav = document.getElementById('views'), lab = nav.querySelector('.name'), no = nav.querySelector('.no'), row = nav.querySelector('.row'); let cur = 0, hov = -1, idle = 0;
  const show = () => { const i = hov >= 0 ? hov : cur; no.textContent = String(i + 1).padStart(2, '0'); lab.textContent = VIEWS[i].name; nav.classList.toggle('peek', hov >= 0 && hov !== cur); };
  const bs = VIEWS.map((v, i) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', v.name); if (v.id === 'port') b.className = 'gap'; b.appendChild(document.createElement('i')); b.addEventListener('click', () => { rig.select(i); b.blur(); }); b.addEventListener('pointerenter', () => { hov = i; show(); }); b.addEventListener('focus', () => { if (b.matches(':focus-visible')) { hov = i; show(); } }); b.addEventListener('blur', () => { hov = -1; show(); }); row.appendChild(b); return b; });
  row.addEventListener('pointerleave', () => { hov = -1; show(); });
  const mark = i => { cur = i; bs.forEach((b, k) => k === i ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')); show(); wake(); };
  const wake = () => { nav.classList.remove('dim'); clearTimeout(idle); idle = setTimeout(() => nav.classList.add('dim'), 4200); };
  rig.onview = mark; mark(rig.i); addEventListener('pointermove', wake, { passive: true });
  addEventListener('keydown', e => { if (e.ctrlKey || e.altKey || e.metaKey || document.body.classList.contains('export')) return; const k = KEYS.indexOf(e.key); if (e.key.length === 1 && k >= 0) rig.select(k); else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') rig.select(cur + 1); else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') rig.select(cur - 1); else if (e.key === 'Home') rig.select(0); else return; e.preventDefault(); wake(); });
  return { mark };
}
