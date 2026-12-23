// 实战演示：编排好的局面 + 真实战斗逻辑 + 走同一套界面事件的光标；以及逐帧导出接口
import { $, el, img } from './dom.js';
import { icon } from './icons.js';

const at = (s, x, y) => y * s.g.w + x;
const T = (s, type, x, y, dir = 0, lv = 1, hp = 1) => s.place(type, at(s, x, y), dir, { free: true, level: lv === 1 ? 1 : 2, branch: typeof lv === 'string' ? lv : null, hp });
const E = (s, type, gate, x, y, o = {}) => s.spawn(type, gate, { cell: at(s, x, y), ...o });
const cardOf = q => () => { const r = $(`[data-card="${q}"]`)?.getBoundingClientRect(); return r ? [r.left + r.width * 0.52, r.top + r.height * 0.45] : null; };
const elOf = (q, fx = 0.5) => () => { const r = $(q)?.getBoundingClientRect(); return r ? [r.left + r.width * fx, r.top + r.height * 0.55] : null; };
const cell = (x, y, h = 0.1) => a => { const p = a.cam.project(x, h, y); return [p.x, p.y]; };
const scr = (fx, fy) => a => [a.w * fx, a.h * fy];
const pose = (x, z, dist, pitch = 0.72, yaw = 0) => () => ({ x, y: 0, z, dist, pitch, yaw });
const OV = a => a.cam.fit(); const OVZ = k => a => { const f = a.cam.fit(); return { ...f, dist: f.dist * k }; };
// 跟随一组敌人的重心
const follow = (pick, base, dist, pitch, yaw = 0, mix = 0.6) => a => { const L = a.sim.enemies.filter(e => !e.dead && pick(e)); let x = base[0], z = base[1]; if (L.length) { let sx = 0, sz = 0; for (const e of L) { sx += e.x; sz += e.z; } x += (sx / L.length - x) * mix; z += (sz / L.length - z) * mix; } return { x, y: 0, z, dist, pitch, yaw }; };

export const DEMOS = [
  {
    id: 'demo-1', map: 'intranet', name: '分段取舍', len: 18.5, thumb: 'gate', net: { iso: [2] },
    desc: '办公网段快守不住了。把网闸拖到西边界节点，让入口 A 改走 DMZ 互联，敌人当场掉头。',
    setup(s) {
      s.wave = 9; s.phase = 'combat'; s.waveClock = 20; s.compute = 312; s.intel = 7; s.integrity = 17; s.time = 402;
      T(s, 'firewall', 5, 9, 0, 2, 0.82); T(s, 'repair', 6, 8, 0, 1); T(s, 'interceptor', 4, 8, 2.4, 'b', 0.55); T(s, 'honeypot', 5, 6, 0, 1, 0.2);
      T(s, 'interceptor', 8, 1, 0.1, 'b'); T(s, 'sandbox', 11, 3, 0, 2); T(s, 'interceptor', 11, 1, -0.7, 'a', 0.9); T(s, 'firewall', 12, 4, 0, 1, 0.8); T(s, 'repair', 13, 4, 0, 1); T(s, 'interceptor', 15, 7, 0.6, 1);
      for (const [t, x, y, o] of [['worm', 5, 9, 0], ['worm', 5, 8, 0], ['worm', 5, 8, 0.2], ['worm', 5, 6], ['worm', 5, 5], ['worm', 5, 5, 0.2], ['flood', 5, 4], ['worm', 5, 3], ['ransom', 5, 3, -0.15], ['worm', 5, 3, 0.2], ['worm', 5, 2], ['trojan', 5, 2, 0.15], ['worm', 5, 1], ['packer', 5, 1], ['worm', 5, 1, 0.2]]) { const e = E(s, t, 'A', x, y, { lane: o || (s.rng() - 0.5) * 0.4, wave: 7 }); e.copied = true; if (t === 'trojan') s.reveal(e, 'legacy'); }
      for (const [t, x, y] of [['worm', 17, 1], ['worm', 16, 5], ['ransom', 14, 2], ['worm', 13, 2], ['worm', 12, 3]]) { const e = E(s, t, 'B', x, y, { wave: 7 }); e.copied = true; }
      s.queue = [...[21.2, 22, 22.7, 23.4, 24.2, 25.6, 27].map(a => ({ at: a, e: 'worm', gate: 'A' })), { at: 21.8, e: 'ransom', gate: 'A' }, { at: 23, e: 'packer', gate: 'A' }, { at: 24.5, e: 'flood', gate: 'B' }, { at: 26, e: 'worm', gate: 'B' }, { at: 27, e: 'worm', gate: 'B' }, { at: 30, e: 'trojan', gate: 'B' }, { at: 60, e: 'worm', gate: 'A' }].sort((a, b) => a.at - b.at);
    },
    cam: [[0, 0.01, OV], [1.2, 1.8, pose(8.4, 5.4, 21.5, 0.86, 0.06)], [8.6, 1.6, pose(6.4, 4.4, 15.5, 0.74, 0.1)], [10.6, 2.2, follow(e => e.gate === 'A' && e.z < 4.6 && e.x > 4, [10, 3], 14.5, 0.72, -0.06, 0.5)], [16.7, 1.7, OV]],
    subs: [[0.2, 2.3, '第 9 波，入口 <b>A</b> 的流量压向办公网段'], [2.5, 4.8, '取网闸，拖向<b>西边界节点</b>'], [4.9, 8.0, '预览：<b>A</b> 将折向 DMZ 互联，与 <b>B</b> 汇流'], [8.3, 11.0, '节点隔离，办公网段的敌人掉头'], [11.3, 16.2, 'DMZ 互联的火力接手，西侧防火墙顶住了余下的敌人'], [16.5, 18.5, '西侧守住了，少数漏网，压力转到 DMZ']],
    acts: d => { d.cur(scr(0.56, 0.6)); d.move(2.2, 1.0, cardOf('tower:gate')); d.down(3.4); d.move(3.5, 1.35, cell(5, 7)); d.move(4.9, 0.5, cell(5.08, 7.05)); d.up(6.1); d.move(6.8, 0.75, elOf('[data-act=popYes]')); d.click(8.0); d.move(8.6, 1.1, scr(0.66, 0.66)); },
  },
  {
    id: 'demo-2', map: 'backbone', name: '旁路直通', len: 19.5, thumb: 'flood', net: { down: [20, 3] },
    desc: '洪峰到来，洪泛团冲垮北岸汇聚的网闸，两路流量涌回数据中心 X。玩家用协议降级拖住入口 A。',
    setup(s) {
      s.wave = 9; s.phase = 'combat'; s.waveClock = 18; s.compute = 268; s.intel = 6; s.integrity = 15; s.time = 468;
      T(s, 'gate', 6, 5, 0, 1, 0.62); T(s, 'repair', 5, 4, 0, 1); T(s, 'interceptor', 5, 5, 0.3, 1, 0.8); T(s, 'interceptor', 7, 4, -1.0, 'b', 0.75); T(s, 'interceptor', 7, 5, 0.1, 1, 0.24);
      T(s, 'firewall', 6, 9, 0, 1, 0.8); T(s, 'interceptor', 5, 10, 0.1, 1); T(s, 'sandbox', 7, 9, 0, 1);
      T(s, 'firewall', 17, 8, 0, 2, 0.6); T(s, 'interceptor', 18, 4, 0.9, 'b', 0.85); T(s, 'sandbox', 18, 2, 0, 2); T(s, 'interceptor', 16, 4, 1.2, 1, 0.7); T(s, 'repair', 16, 2, 0, 1, 0.8);
      for (const [t, g, x, y, l] of [['flood', 'C', 6, 4, 0], ['flood', 'C', 6, 3, -0.1], ['flood', 'B', 6, 2, 0.1], ['worm', 'C', 4, 3], ['worm', 'C', 3, 3], ['worm', 'C', 3, 3, 0.2], ['ransom', 'C', 3, 3, -0.2], ['worm', 'B', 9, 1], ['worm', 'B', 10, 2], ['worm', 'B', 11, 2], ['worm', 'C', 2, 3], ['worm', 'C', 1, 3], ['worm', 'B', 13, 2], ['worm', 'A', 17, 6], ['worm', 'A', 17, 7]]) { const e = E(s, t, g, x, y, { lane: l ?? (s.rng() - 0.5) * 0.4, wave: 7 }); e.copied = true; }
      s.queue = [...[18.5, 19.4, 20.2, 21, 22.4, 23.2, 24].map(a => ({ at: a, e: 'worm', gate: 'A' })), { at: 19, e: 'trojan', gate: 'A' }, { at: 21.6, e: 'flood', gate: 'A' }, { at: 23.6, e: 'ransom', gate: 'A' }, { at: 25, e: 'trojan', gate: 'A' }, { at: 20, e: 'worm', gate: 'C' }, { at: 21, e: 'worm', gate: 'B' }, { at: 23, e: 'worm', gate: 'C' }, { at: 26, e: 'worm', gate: 'A' }, { at: 21, e: 'drone', gate: 'A' }, { at: 22, e: 'drone', gate: 'A' }, { at: 19.5, e: 'drone', gate: 'C' }, { at: 60, e: 'worm', gate: 'A' }].sort((a, b) => a.at - b.at);
    },
    script: [[5.6, s => { const n = s.nodes.find(n => n.key === '2'); if (n.tower) n.tower.hp = Math.min(n.tower.hp, 60); }]],
    cam: [[0, 0.01, OV], [1.3, 1.6, pose(6.2, 5.0, 14.5, 0.74, 0.1)], [6.6, 1.2, pose(6.0, 6.4, 17, 0.8, 0.08)], [8.5, 1.5, pose(18.6, 4.8, 15.5, 0.78, -0.08)], [13.4, 1.8, follow(e => e.gate === 'A' && e.x > 15, [18.6, 4.2], 13.2, 0.72, -0.12, 0.35)], [17.6, 1.7, OV]],
    subs: [[0.2, 2.5, '洪峰：三个入口同时大量出兵'], [2.7, 6.0, '洪泛团轮番冲击<b>北岸汇聚</b>的网闸'], [6.2, 8.8, '网闸被冲垮，旁路直通，<b>C、B</b> 改回数据中心 X'], [9.0, 12.2, '在 <b>A</b> 的路线上投放<b>协议降级</b>'], [12.8, 17.2, '链路改用旧协议：敌人减速，木马显形'], [17.5, 19.5, 'A 被拖住，南岸还有时间应对']],
    acts: d => { d.cur(scr(0.6, 0.62)); d.move(7.9, 1.0, cardOf('item:downgrade')); d.down(9.05); d.move(9.15, 1.3, cell(20, 3)); d.move(10.5, 0.5, cell(20.05, 2.95)); d.up(11.2); d.move(11.45, 0.7, elOf('[data-act=popYes]')); d.click(12.35); d.move(12.9, 1.1, scr(0.7, 0.7)); },
  },
  {
    id: 'demo-3', map: 'airgap', name: '蛰影现身', len: 21, thumb: 'umbra', net: { cut: [[5, 9], [5, 10], [5, 11]] },
    desc: '第 16 波，蛰影锁死前方一段运维环，各入口重新收敛。玩家选中修复进程，释放冗余切换。',
    setup(s) {
      s.wave = 16; s.phase = 'combat'; s.waveClock = 60; s.compute = 194; s.intel = 5; s.integrity = 13; s.time = 1086;
      T(s, 'repair', 4, 8, 0, 2, 0.8); T(s, 'interceptor', 6, 8, 3.1, 'b', 0.5); T(s, 'interceptor', 4, 6, 2.3, 'b', 0.55); T(s, 'interceptor', 4, 4, 1.75, 'a', 0.6); T(s, 'sandbox', 6, 6, 0, 2, 0.6); T(s, 'firewall', 5, 7, 0, 2, 0.55); T(s, 'interceptor', 4, 10, 2.6, 'b', 0.3);
      T(s, 'firewall', 17, 9, 0, 2, 0.28); T(s, 'interceptor', 18, 8, -0.5, 'b', 0.8); T(s, 'repair', 16, 8, 0, 1, 0.8); T(s, 'sandbox', 13, 10, 0, 2); T(s, 'interceptor', 12, 2, 0.5, 1); T(s, 'firewall', 13, 3, 0, 1, 0.8);
      const b = E(s, 'umbra', 'A', 4, 5); b.hp = 3300; b.maxHp = 9000; b.phase = 2; b.timers.lock = 99; b.timers.brood = 99; b.t = 0; this.boss = b.id;
      for (const [t, g, x, y, l] of [['worm', 'A', 5, 6], ['worm', 'A', 5, 6, 0.2], ['trojan', 'A', 5, 6, -0.2], ['ransom', 'B', 6, 3], ['ransom', 'A', 2, 5, 0.1], ['worm', 'B', 8, 3], ['worm', 'B', 9, 3], ['flood', 'B', 10, 3], ['worm', 'A', 1, 5], ['worm', 'A', 1, 5, 0.2], ['packer', 'A', 2, 5, -0.1], ['worm', 'C', 19, 6], ['worm', 'C', 18, 6], ['flood', 'C', 20, 6]]) { const e = E(s, t, g, x, y, { lane: l ?? (s.rng() - 0.5) * 0.4, wave: 9 }); e.copied = true; if (t === 'trojan') s.reveal(e, 'legacy'); }
      s.queue = [{ at: 61, e: 'worm', gate: 'B' }, { at: 62, e: 'worm', gate: 'A' }, { at: 63, e: 'worm', gate: 'B' }, { at: 63.5, e: 'ransom', gate: 'C' }, { at: 65, e: 'worm', gate: 'A' }, { at: 66, e: 'trojan', gate: 'B' }, { at: 67, e: 'worm', gate: 'C' }, { at: 69, e: 'worm', gate: 'A' }, { at: 120, e: 'worm', gate: 'A' }];
    },
    script: [[3.0, s => { const b = s.enemies.find(e => e.boss); s.castHole(b, 'lock', 3, 11, 3, [at(s, 5, 9), at(s, 5, 10), at(s, 5, 11)]); }]],
    cam: [[0, 0.01, OV], [1.3, 1.7, pose(5.8, 7.2, 15, 0.7, 0.16)], [6.1, 1.6, pose(8.8, 7.6, 22.5, 0.86, 0.04)], [9.0, 1.4, pose(5.8, 7.0, 14, 0.7, 0.14)], [12.6, 2.4, follow(e => e.boss, [5.4, 6.6], 12.2, 0.64, 0.26, 0.55)], [18.9, 1.8, OV]],
    subs: [[0.2, 2.6, '第 16 波，<b>蛰影</b>已进入运维环'], [3.1, 6.0, '它正在锁定前方一段运维环'], [6.2, 9.0, '锁死生效，各入口的路线重新收敛'], [9.2, 11.9, '设备接连被加密，选中<b>修复进程</b>'], [12.3, 16.4, '<b>冗余切换</b>：护盾展开，加密解除'], [16.7, 21, '防线顶住了这一轮，蛰影仍在推进']],
    acts: d => { d.cur(scr(0.62, 0.6)); d.move(8.9, 1.1, cell(4, 8, 0.75)); d.click(10.45); d.move(11.0, 0.95, elOf('.sk', 0.45)); d.click(12.2); d.move(13.0, 1.2, scr(0.7, 0.72)); },
  },
];

const ease = u => { u = Math.max(0, Math.min(1, u)); return u * u * u * (u * (u * 6 - 15) + 10); };
const SVG = '<svg viewBox="0 0 32 32" width="100%" height="100%"><path d="M4 2.5 4 25.5 10.3 19.8 14.6 29.5 19 27.5 14.8 18 23.3 17.5z" fill="#f8f2e4" stroke="#07131a" stroke-width="2.2" stroke-linejoin="round"/></svg>';

export class Demo {
  constructor(app, def) { this.app = app; this.def = def; this.t = 0; this.seg = []; this.ev = []; this.done = false; this.sent = false; this.pos = [0, 0]; }
  // 编排接口
  cur(f) { this.first = f; } move(t, d, f) { this.seg.push({ t, d, f }); } down(t) { this.ev.push([t, 'down']); } up(t) { this.ev.push([t, 'up']); } click(t) { this.ev.push([t, 'down'], [t + 0.11, 'up']); }
  start() {
    const a = this.app, d = this.def; a.mode = 'demo'; a.demo = this; a.paused = false; a.speed = 1; a.clock = 0; a.ui.clock = 0; a.noIntro = true; a.view.showAll = false; a.view.uiT = 0;
    a.load(d.map, { seed: 4242, immortal: true }, s => { d.setup(s); for (const k of ['worm', 'flood', 'trojan', 'ransom', 'drone', 'packer', 'umbra', 'puppet', 'mirage']) s.seen.add(k); s.log = [{ time: s.time - 6, wave: s.wave, kind: 'wave', text: `第 ${s.wave} 波：${s.waves[s.wave - 1].title}` }]; s.stats.perWave = []; });
    a.audio.setScene(d.map); a.ui.enterBattle(); this.ui = el(`<div class="demoui"><div class="dtag pane"><span>实战演示 · ${d.name}</span><div class="bar"><i></i></div><button class="btn" data-act="exitDemo" data-ok="1">${icon('close')}退出<span class="key">Esc</span></button></div><div class="cur">${SVG}</div></div>`); a.ui.root.append(this.ui); a.ui.hud.el.classList.replace('in', 'indemo');
    d.acts(this); this.seg.sort((x, y) => x.t - y.t); this.ev.sort((x, y) => x[0] - y[0]); this.sc = (d.script || []).slice(); this.c = this.ui.querySelector('.cur'); this.bar = this.ui.querySelector('.dtag .bar i'); this.pos = this.first(a); a.camMode = (c, dt) => this.camera(c, dt); this.camI = -1; this.camera(a.cam, 0); this.drawCur();
  }
  camera(c, dt) {
    const L = this.def.cam, t = this.t; while (this.camI + 1 < L.length && L[this.camI + 1][0] <= t + 1e-6) { this.camI++; this.from = this.camI ? { ...c.s } : null; }
    const [t0, d, f] = L[this.camI], to = { ...f(this.app) }; if (f !== OV) to.z += to.dist * 0.035; this.tg = !this.tg || this.tgI !== this.camI ? to : (() => { const o = {}; for (const k in to) o[k] = this.tg[k] + (to[k] - this.tg[k]) * (1 - Math.exp(-dt * 2.2)); return o; })(); this.tgI = this.camI;
    const k = ease((t - t0) / d); for (const n in c.s) c.s[n] = this.from ? this.from[n] + (this.tg[n] - this.from[n]) * k : this.tg[n]; c.goal = { ...c.s }; c.apply(dt, this.app.clock);
  }
  tick(dt) {
    if (this.done) return; const a = this.app; this.t += dt; const t = this.t;
    while (this.sc.length && this.sc[0][0] <= t) this.sc.shift()[1](a.sim);
    // 光标：最小急动度曲线，略带弧度
    const S = this.seg; let i = -1; for (let k = 0; k < S.length; k++) if (S[k].t <= t) i = k; if (i >= 0) { const s = S[i]; if (!s.from) s.from = this.pos.slice(); const to = s.f(a) || s.last || s.from; s.last = to; const u = ease((t - s.t) / s.d), dx = to[0] - s.from[0], dy = to[1] - s.from[1], b = Math.sin(u * Math.PI) * 0.045; this.pos = [s.from[0] + dx * u - dy * b, s.from[1] + dy * u + dx * b]; }
    this.fire('pointermove'); while (this.ev.length && this.ev[0][0] <= t) { const [, k] = this.ev.shift(); if (k === 'down') { this.dn = this.under(); this.fire('pointerdown'); this.c.classList.add('dn'); this.hv?.classList.add('act'); const r = el('<div class="clk"></div>'); r.style.left = this.pos[0] + 'px'; r.style.top = this.pos[1] + 'px'; this.ui.append(r); this.rings = [...(this.rings || []), [r, t + 0.45]]; } else { const u = this.under(); this.hv?.classList.remove('act'); this.fire('pointerup'); this.c.classList.remove('dn'); const q = this.dn?.closest?.('button'); if (q && u && q === u.closest?.('button')) q.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: this.pos[0], clientY: this.pos[1] })); } }
    this.rings = (this.rings || []).filter(([r, e]) => { if (t > e) { r.remove(); return false; } return true; });
    const sb = this.def.subs.find(q => t >= q[0] && t < q[1]); if (sb !== this.sb) { this.sb = sb; this.se?.remove(); this.se = sb ? el(`<div class="subt">${sb[2]}</div>`) : null; if (sb) this.ui.append(this.se); }
    this.bar.style.transform = `scaleX(${Math.min(1, t / this.def.len).toFixed(4)})`; this.drawCur();
    if (t >= this.def.len && !a.virtual) this.finish();
  }
  drawCur() { this.c.style.transform = `translate(${this.pos[0].toFixed(1)}px,${this.pos[1].toFixed(1)}px)${this.c.classList.contains('dn') ? ' scale(.88)' : ''}`; }
  under() { return document.elementFromPoint(this.pos[0], this.pos[1]) || this.app.canvas; }
  fire(type) { const u = this.under(), h = u.closest?.('button, .card'); if (h !== this.hv) { this.hv?.classList.remove('hov', 'act'); this.hv = h; h?.classList.add('hov'); if (h) this.app.audio.play('hover'); } u.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: this.pos[0], clientY: this.pos[1], button: 0, buttons: 1, pointerId: 77, pointerType: 'mouse' })); }
  finish() { this.done = true; const i = DEMOS.indexOf(this.def), n = DEMOS[i + 1], a = this.app; a.paused = true; this.se?.remove(); this.c.remove(); this.ui.append(el(`<div class="dend"><div class="pane dlg"><div class="plate"><span>演示结束</span><small>${this.def.name}</small></div><div class="bd">${n ? `<button class="btn pri" data-act="demo" data-arg="${n.id}" data-ok="1">${icon('next')}下一段：${n.name}</button>` : ''}<button class="btn ${n ? '' : 'pri'}" data-act="start" data-arg="${this.def.map}" data-ok="1">${icon('shield')}亲自布防这张网络</button><button class="btn" data-act="demo" data-arg="${this.def.id}" data-ok="1">${icon('restart')}重看这一段</button><button class="btn" data-act="exitDemo" data-ok="1">${icon('back')}返回演示列表</button></div></div></div>`)); this.ui.style.pointerEvents = 'none'; }
  stop() { const a = this.app; a.input.cancel(true); this.hv?.classList.remove('hov', 'act'); this.ui?.remove(); a.camMode = null; a.noIntro = false; a.demo = null; a.paused = false; }
  exit() { if (this.app.virtual) return; this.app.ui.wipe(); this.app.toMenu('demos', this.def.map); }
}

// ---------- 逐帧导出 ----------
export function installExport(app) {
  let fps = 60, cur = -1, id = null, frames = 0, seen = new Map();
  const painted = () => new Promise(r => { let d = false; const f = () => { if (!d) { d = true; r(); } }; requestAnimationFrame(() => requestAnimationFrame(f)); setTimeout(f, 400); });
  // 界面动效改由虚拟时间驱动
  const sync = t => { for (const a of document.getAnimations()) { if (!seen.has(a)) { seen.set(a, t); a.pause(); } const e = a.effect.getComputedTiming().endTime, c = (t - seen.get(a)) * 1000; if (c >= e) { if (a.playState !== 'finished') a.finish(); } else a.currentTime = c; } };
  const boot = () => { app.demo?.stop(); app.ui.modal = null; document.querySelectorAll('.modal, .wipe').forEach(e => e.remove()); app.lab = null; app.startDemo(id); app.ui.saved = null; seen = new Map(); cur = -1; };
  const step = () => { cur++; app.frame(cur ? 1 / fps : 0); sync(cur / fps); };
  window.videoExport = {
    runs: DEMOS.map(d => d.id),
    async begin(run, o = {}) { const d = DEMOS.find(q => q.id === run); if (!d) throw new Error(`未知的演示：${run}`); while (!app.ready) await new Promise(r => setTimeout(r, 30)); fps = o.fps || 60; id = run; frames = Math.round(d.len * fps); app.virtual = true; app.audio.silence(true); document.body.classList.add('vexport'); await document.fonts?.ready; boot(); await painted(); return { frames }; },
    async frame(i) { if (!app.virtual) throw new Error('请先调用 begin'); i = Math.max(0, Math.min(frames - 1, i | 0)); if (i < cur) boot(); while (cur < i) step(); await painted(); return i; },
    step, end() { if (!app.virtual) return; app.virtual = false; seen = new Map(); document.body.classList.remove('vexport'); app.audio.silence(false); app.toMenu('demos', app.demo?.def.map); for (const a of document.getAnimations()) if (a.playState === 'paused') a.play(); },
  };
}
