// 战斗：状态、编排与输入。画面在 battle_hud.js（常驻信息）与 battle_cine.js（演出）
import { clamp, lerp, E, seg, approach, hash, comma, vec } from '../core/util.js';
import { C, Sail } from '../core/gfx.js';
import { W, H } from '../core/app.js';
import { EL } from '../art/livery.js';
import { SKIES, mixSky } from '../art/skies.js';
import { SKILLS, BOSS, FINISH, statsOf } from '../data/data.js';
import { drawHud, drawPause } from './battle_hud.js';
import { drawCine, drawMoment, CINE } from './battle_cine.js';

const LAYER = BOSS.hp / BOSS.layers, FLOOR = 11.6e6;
// 队友的喊话：同一个人说话要像同一个人
export const LINES = {
  ailin: { sk: ['跟上这阵风！', '从侧面切进去！'], link: '就是现在，一起上！', low: '还没完……！', og: '风啊，听我号令！', chain: '乘着这阵风！', win: '……风停了。' },
  luoke: { sk: ['枪尖都烧红了！', '正面交给我！'], link: '热血沸腾起来了！', low: '嘶……烫手啊。', og: '烧穿它！', chain: '接得漂亮，看我的！', win: '痛快！' },
  xiya: { sk: ['瞄准弱点了。', '水会记住它的形状。'], link: '潮水正向我们涌来。', low: '请退到我身后。', og: '月啊，引我潮声。', chain: '我来接上。', win: '火，熄灭了。' },
  baerduo: { sk: ['给我趴下！', '骨头够硬的！'], link: '哈，手感来了！', low: '这点伤算什么！', og: '山也得让路！', chain: '最后一斧，算我的！', win: '收工，喝酒去！' },
  lin: { sk: ['……看不见的才致命。', '影子借我一用。'], link: '……嗯，合拍。', low: '……大意了。', og: '夜幕，落下。', chain: '……接上了。', win: '……结束了。' },
  weiaola: { sk: ['笑一个，要开枪啦！', '弹道计算完毕。'], link: '这节奏，太棒了！', low: '裙角都烧焦了！', og: '天亮了哦。', chain: '压轴的来啦！', win: '完美谢幕！' },
};

const BS = [[-266, -118], [308, 46], [-34, -172], [-270, 108], [300, -190], [56, 198], [-440, -4], [480, 150]], NS = [[-96, -44], [104, -52], [84, 62], [-104, 52], [0, -104], [6, 104], [-160, -128], [176, 172]];
export class BattleScene {
  constructor() { this.S = Array.from({ length: 12 }, () => new Sail([0, 0], [0, 0], [0, 0], [0, 0])); }
  enter(d) {
    const sv = this.app.save; this.bt = 0; this.skyT = this.app.t; this.q = []; this.hits = []; this.hc = 0; this.paused = false; this.pz = 0; this.left = false;
    this.M = sv.party.map((id, i) => { const ch = sv.chars[id], st = statsOf(ch); return { id, ch, st, i, el: ch.el, hp: st.hp, hpG: st.hp, og: [52, 40, 60, 28][i], full: -9, cd: [0, 0, 0, 0], rd: [-9, -9, -9, -9], use: [-9, -9, -9, -9], no: [-9, -9, -9, -9], hurt: -9, heal: -9, up: -9, say: null, dealt: 0, ln: 0 }; });
    this.hp = this.hpG = BOSS.hp; this.hpS = 0; this.fall = []; this.mode = 6; this.modeS = 6; this.state = 'normal'; this.link = 58; this.linkS = 58; this.boss = null; this.bHurt = -9; this.slow = false; this.clear = 0; this.brkT = 0;
    this.sl = [NS.map((_, i) => -9 + i * .01), BS.map((_, i) => -9 + i * .01)]; this.idle = 0; this.aiT = .4; this.castT = 1.1; this.allyT = 1.9; this.act = null; this.cine = null; this.mom = null; this.hud = 0; this.ogNo = -9; this.ogPop = -9; this.lk = { x: 1010, y: 440 }; this.lkIn = -9; this.combo = 0; this.calm = this.heat = this.hudA = this.bossA = this.clearT = 0; this.jump = 0; this.hpB = null;
    this.setPh(d.at === 'ougi' ? 'over' : 'intro'); if (d.at === 'ougi') { this.hp = this.hpG = this.hpS = 12.6e6; this.hud = 1; this.lkIn = -2; this.M.forEach(m => { m.og = 100; m.full = 0; m.hp *= .62; m.hpG = m.hp; }); this.mode = 100; this.state = 'over'; this.jump = 1.5; }
    if (d.at !== 'ougi') this.moment('intro', 3.5);
  }
  leave() { this.cine = null; this.mom = null; }
  get lead() { return this.M[0]; }
  setPh(p) { this.ph = p; this.pt = 0; this.p0 = -1; }
  X(T) { return this.p0 < T && this.pt >= T; }
  after(d, fn) { this.q.push({ t: this.bt + d, fn }); }
  moment(k, d, o) { this.mom = { k, t: 0, d, ...(o || {}) }; }
  say(m, s, d = 1.9) { if (!m) return; m.say = { s, t: 0, d }; }
  rnd() { return hash(++this.hc * 7919 + 13); }

  // ---------- 伤害 ----------
  // k: n 普通 / c 暴击 / w 弱点
  damage(m, v, k, o) {
    o = o || {}; v = Math.round(v * (this.state === 'break' ? 1.5 : 1) * (this.slow ? 1.3 : 1)); const soft = this.ph === 'brk' ? 0 : o.cine ? 1 : clamp((this.hp - FLOOR) / 2.4e6);
    const l0 = this.layer; this.hp = Math.max(this.ph === 'brk' || this.ph === 'win' ? 0 : 3e5, this.hp - v * soft); const l1 = this.layer; for (let l = l0; l > l1; l--) { this.fall.push({ l, t: this.bt }); this.app.shake(4, .25); }
    m.dealt += v; this.bHurt = this.bt; this.combo++; this.comboT = this.bt;
    if (!o.cine) { const s = v / 1e6; if (this.state === 'normal') this.mode = Math.min(99, this.mode + s * 5.2); else if (this.state === 'over') this.mode = Math.max(38, this.mode - s * 11); m.og = Math.min(100, m.og + (o.user ? 1.2 : .25)); if (this.ph === 'fight' && o.user) this.link = Math.min(100, this.link + .5); }
    if (o.show !== false) { const P = this.slot(k), j = hash(this.hc * 31 + 5) - .5; this.hits.push({ v, k, t0: this.bt, x: this.lk.x + P[0] + j * 26, y: this.lk.y + P[1] + j * 14, s: o.s || 1, el: m.el, dx: Math.sign(P[0]) || 1, hs: this.hc }); if (this.hits.length > 34) this.hits.shift(); this.hc++; }
  }
  // 伤害数字的落点：大字分列锁定圈外侧，小字落在圈内，轮流取最久没用过的一格
  slot(k) { const A = k === 'n' ? NS : BS, U = this.sl[k === 'n' ? 0 : 1]; let j = 0; for (let i = 1; i < A.length; i++) if (U[i] < U[j] && !(this.boss && k !== 'n' && i === 2)) j = i; U[j] = this.bt + (k === 'n' ? 0 : hash(this.hc) * .05); return A[j]; }
  get layer() { return Math.ceil(this.hp / LAYER - 1e-6); }
  strike(m, o) { // 一次普通攻击
    const st = m.st, w = m.el === BOSS.weak, r = this.rnd(), crit = r < st.crit / 100 + (this.slow ? .2 : 0); const k = w && this.rnd() < .75 ? 'w' : crit ? 'c' : 'n'; const base = st.atk * (13.4 + this.rnd() * 5); this.damage(m, base * (k === 'c' ? 2.2 : k === 'w' ? 3.1 : 1), k, o);
  }
  // ---------- 技能 ----------
  cast(i, user) {
    const m = this.lead; if (this.cine || this.ph === 'intro' || this.ph === 'win' || !this.hud) return; if (m.cd[i] > 0) { if (user) { m.no[i] = this.bt; this.app.shake(2, .15); } return; }
    this.useSkill(m, i, user); this.act = { id: m.ch.sk[i], i, t: 0 }; if (user) { this.app.punch(.012, .2); }
  }
  useSkill(m, i, user) {
    const s = SKILLS[m.ch.sk[i]]; m.cd[i] = s.cd * (this.slow ? .6 : 1); m.use[i] = this.bt; if (this.ph === 'fight') this.link = Math.min(100, this.link + (user ? 3 : 0)); m.og = Math.min(100, m.og + (user ? 7 : 2));
    if (s.kind === 'heal') this.M.forEach(q => { q.heal = this.bt; q.hp = Math.min(q.st.hp, q.hp + q.st.hp * .32); });
    if (s.kind === 'buff' || s.kind === 'guard') { this.M.forEach(q => { q.up = this.bt; }); if (s.id === 'ai4') this.M.forEach(q => { q.og = Math.min(100, q.og + 10); }); }
    const tot = m.st.atk * s.mv * 48, n = s.hits, w = m.el === BOSS.weak; if (s.mv < .7) return;
    for (let k = 0; k < n; k++) this.after(.18 + k * Math.min(.13, .8 / n), () => { const last = k === n - 1, kd = w ? 'w' : last || this.rnd() < .3 ? 'c' : 'n'; this.damage(m, tot / n * (.85 + this.rnd() * .3) * (kd === 'w' ? 1.5 : kd === 'c' ? 1.4 : 1), kd, { s: last ? 1.25 : 1, user }); if (last) { this.app.shake(user ? 7 : 4, .25); if (user) this.app.shock(this.lk.x, this.lk.y, .016, .45); } });
  }
  tap() { if (this.cine || this.paused || this.ph === 'intro' || this.ph === 'win') return; this.idle = 0; this.strike(this.lead, { user: true, s: 1.1 }); this.app.shake(2, .12); }

  // ---------- 奥义 ----------
  ougi(user) {
    const m = this.lead; if (this.cine || this.ph === 'intro' || this.ph === 'win' || this.ph === 'brk') return; if (m.og < 100) { if (user) { this.ogNo = this.bt; this.app.shake(2, .15); } return; }
    let list = [m]; const rest = this.M.slice(1); if (this.ph === 'over') { rest.forEach(q => { q.og = 100; }); list = [m, ...rest]; } else list = [m, ...rest.filter(q => q.og >= 100)];
    const full = list.length === 4, unit = [1.28e6, 1.5e6, 2.2e6, 1.9e6]; const segs = list.map((q, i) => ({ k: 'og', m: q, n: i + 1, d: i ? CINE.og2 : CINE.og1, v: Math.round((full ? unit[i] : .62e6 + i * .14e6) * (.96 + this.rnd() * .08) * (q.el === BOSS.weak && !full ? 1.4 : 1)) + 7, hits: [12, 9, 14, 6][i] }));
    if (full) segs.push({ k: 'full', d: CINE.full }, { k: 'fin', d: CINE.fin, el: m.el }, { k: 'total', d: CINE.total }); else if (list.length > 1) segs.push({ k: 'total', d: 1.5 });
    this.cine = { segs, i: 0, t: 0, p0: -1, list, full, sum: 0, user }; this.boss = null; this.hits = []; this.act = null; this.app.shake(6, .4); this.app.punch(.10, .45); this.app.radial(.16, .5, this.lk.x / W, 1 - this.lk.y / H, .004); this.M.forEach(q => { q.say = null; });
  }
  cineStep(dt) {
    const c = this.cine, s = c.segs[c.i], a = this.app; c.p0 = c.z ? c.t : -1; c.t += dt; c.z = true; const at = T => c.p0 < T && c.t >= T;
    if (s.k === 'og') {
      const A = s.n === 1 ? CINE.a1 : 0, B = s.n === 1 ? CINE.b1 : CINE.b2; const col = EL[s.m.el];
      if (at(A + .001)) { a.flash('#ffffff', .85, .22); a.impact(.05, col.dk, '#ffffff', .42); a.shake(12, .35); s.m.og = 0; s.m.full = -9; }
      for (let i = 0; i < 4; i++) if (at(A + .14 + i * .07)) { a.shake(9, .16); }
      if (at(B)) { a.flash('#ffffff', .95, .28); a.impact(.05, col.dk, col.x, .5); a.shake(20, .5); a.radial(.20, .45, .56, .5, .006); a.shock(1060, 520, .05, .6); }
      if (at(B + .08)) { this.damage(s.m, s.v, 'c', { cine: true, show: false }); c.sum += s.v; s.done = this.bt; if (this.state === 'over') this.mode = Math.max(22, this.mode - 9); }
    }
    if (s.k === 'full') { for (let i = 0; i < 4; i++) if (at(.02 + i * .075)) a.shake(12, .2); if (at(.36)) { a.flash('#ffffff', .9, .3); a.impact(.05, C.ink, '#ffffff', .5); a.shake(22, .5); a.punch(.05, .5); } if (at(CINE.full - .16)) a.flash('#ffffff', 1, .5); }
    if (s.k === 'fin') {
      const col = EL[s.el]; if (at(.02)) { s.v = Math.max(3.6e6, Math.round(this.hp - 4.2e5)); } for (let i = 0; i < 4; i++) if (at(CINE.fa + .06 + i * .13)) { a.shake(18, .22); a.flash(i % 2 ? '#ffffff' : col.x, .5, .14); }
      if (at(CINE.fa)) { a.flash('#ffffff', 1, .3); a.impact(.05, col.dk, '#ffffff', .4); } if (at(CINE.fb)) { a.impact(.07, '#ffffff', col.dk, .5, 1); a.impact(.06, col.dk, '#ffffff', .5, 0, .07); a.flash('#ffffff', 1, .34, .13); a.shake(34, .9); a.radial(.26, .5, .5, .5, .010); a.shock(960, 540, .07, 1.0); this.clear = 1; this.clearT = 0; }
      if (at(CINE.fc)) { a.shake(16, .5); const v = s.v, sh = [.4, .2, .2, .2]; this.damage(this.lead, v, 'c', { cine: true, show: false }); this.lead.dealt -= v; this.M.forEach((q, i) => { q.dealt += v * sh[i]; }); c.sum += v; s.done = this.bt; }
      if (c.t > CINE.fc && c.t < CINE.fc + 1.3) this.mode = approach(this.mode, 0, 5, dt);
    }
    if (s.k === 'total') { if (at(.12)) a.shake(10, .3); if (at(.72)) { a.shake(12, .3); a.flash('#ffffff', .35, .2); } }
    if (c.t >= s.d) { const over = c.t - s.d; c.i++; c.t = over; c.z = false; if (c.i >= c.segs.length) this.cineEnd(c); }
  }
  cineEnd(c) {
    this.cine = null; if (c.full) { this.mode = 0; this.state = 'break'; this.brkT = 0; this.setPh('brk'); this.moment('break', 1.5); this.app.impact(.06, '#0a1238', '#ffffff', .5, 1); this.app.flash('#ffffff', .8, .3, .06); this.app.shake(26, .7); this.app.shock(this.lk.x, this.lk.y, .06, .8); } else { this.app.flash('#ffffff', .5, .3); }
  }

  // ---------- 首领的动作 ----------
  threat(n, d, fn) { this.boss = { n, d, t: 0, fn }; }
  maul(r, only) { this.M.forEach((m, i) => { if (only != null && only !== i) return; m.hp = Math.max(m.st.hp * .16, m.hp - m.st.hp * r * (.8 + this.rnd() * .4)); m.hurt = this.bt; if (m.hp / m.st.hp < .4 && !m.lowS) { m.lowS = true; this.after(.3, () => this.say(m, LINES[m.id].low)); } }); this.app.shake(16, .5); this.app.flash('#ff3a1c', .34, .35); }

  // ---------- 编排 ----------
  direct(dt) {
    this.p0 = this.pt; this.pt += dt; const M = this.M, a = this.app, P = this.ph, w = M.find(m => m.el === BOSS.weak) || M[2];
    if (P === 'intro') { if (this.X(2.95)) this.lkIn = this.bt; if (this.pt > 3.0) this.hud = 1; if (this.pt >= 3.5) this.setPh('fight'); return; }
    if (P === 'fight') {
      this.fight(dt, .24); this.gauge(dt); this.link = Math.max(this.link, lerp(58, 100, clamp(this.pt / 8.4)));
      if (this.X(.5)) this.say(M[1], LINES[M[1].id].sk[1]); if (this.X(2.5)) this.threat('熔岩践踏', 1.15, () => this.maul(.26)); if (this.X(4.4)) this.say(w, LINES[w.id].sk[0]);
      if (this.X(5.6)) this.threat('灼热龙息', 1.1, () => this.maul(.34, 0)); if (this.X(7.4)) { M.forEach(m => { m.heal = this.bt; m.hp = Math.min(m.st.hp, m.hp + m.st.hp * .3); m.lowS = false; }); this.say(w, '治愈之雨，请收下。'); }
      if (this.link >= 100) { this.link = 100; this.setPh('link'); this.slow = true; this.boss = null; this.moment('link', 1.75); a.flash('#eafff6', .9, .5); a.shake(12, .4); a.punch(.06, .6); a.shock(1790, 640, .05, .9); M.forEach(m => { m.up = this.bt; }); this.say(M[1], LINES[M[1].id].link); }
    } else if (P === 'link') {
      this.fight(dt, .165); this.gauge(dt); this.link = 100 * (1 - clamp((this.pt - .5) / 4.8)); this.mode = Math.max(this.mode, lerp(50, 99, clamp(this.pt / 5.2)));
      if (this.X(3.2)) this.say(M[3], LINES[M[3].id].link); if (this.pt >= 5.3) { this.slow = false; this.link = 0; this.mode = 100; this.state = 'over'; this.setPh('over'); this.moment('over', 1.9); a.flash('#ff5a2a', .85, .45); a.shake(24, .8); a.impact(.06, '#2a0410', '#ffb03a', .4); a.radial(.12, .6, .5, .6, .005); this.hits = []; }
    } else if (P === 'over') {
      if (this.pt > 1.1) this.fight(dt, .26); this.gauge(dt); this.link = Math.min(30, this.pt * 4); if (this.X(1.5)) this.threat('焰冠·陨落', 1.0, () => this.maul(.42)); if (this.X(2.7)) this.say(M[0], '所有人，把奥义留给这一刻！', 1.6);
      const wait = this.app.settings.auto ? 18 : (this.jump || 3.5); if (this.pt >= wait && M.every(m => m.og >= 100)) this.ougi(false);
    } else if (P === 'brk') {
      this.brkT += dt; if (this.pt > .9) this.fight(dt, .145); this.link = Math.min(60, this.link + dt * 9); if (this.X(1.5)) this.say(M[1], LINES[M[1].id].win); M.forEach(m => { m.hp = Math.min(m.st.hp, m.hp + m.st.hp * .05 * dt); });
      if (this.X(.9)) this.hpB = this.hp; if (this.pt > .9) this.hp = lerp(this.hpB || this.hp, 0, clamp((this.pt - .9) / 1.7)); if (this.pt >= 2.6) { this.hp = 0; this.setPh('win'); this.moment('win', 3.2); a.impact(.08, '#ffffff', '#0a1238', .5, 1); a.flash('#ffffff', 1, .7, .08); a.shake(30, 1); a.punch(.12, .9); a.shock(this.lk.x, this.lk.y, .08, 1.2); a.radial(.22, .8, this.lk.x / W, 1 - this.lk.y / H, .008); this.M.forEach(m => { m.say = null; }); }
    } else if (P === 'win') { this.hud = 0; if (this.pt >= 2.4 && !this.left) { this.left = true; a.go('result', { cols: ['#ffe9b0', '#ffbf2e', '#ff8a3a'], dur: .7, data: this.report() }); } }
  }
  report() { return { dealt: this.M.map(m => Math.round(m.dealt)), party: this.M.map(m => m.id), time: 236.4 + this.bt }; }
  gauge(dt) { this.M.forEach((m, i) => { const r = this.ph === 'over' ? 46 : [5.4, 4.7, 5.4, 5.6][i]; m.og = Math.min(100, m.og + r * dt * (this.slow ? 1.35 : 1)); }); }
  fight(dt, gap) {
    this.aiT -= dt; while (this.aiT <= 0) { this.aiT += gap * (.6 + this.rnd() * .8); const r = this.rnd(); const auto = this.idle > 1.6; const i = auto ? Math.floor(r * 4) : 1 + Math.floor(r * 3); this.strike(this.M[i]); }
    this.allyT -= dt; if (this.allyT <= 0) { this.allyT = 1.5 + this.rnd() * .7; const m = this.M[1 + (this.hc % 3)], i = m.cd.findIndex(c => c <= 0); if (i >= 0) { this.useSkill(m, i, false); m.say = { s: SKILLS[m.ch.sk[i]].n, t: 0, d: 1.5, ic: SKILLS[m.ch.sk[i]].ic }; } }
    if (this.idle > 1.6 && this.ph !== 'brk') { this.castT -= dt; if (this.castT <= 0) { this.castT = 1.9; const m = this.lead, i = m.cd.findIndex(c => c <= 0); if (i >= 0) this.cast(i, false); } }
  }

  // ---------- 输入 ----------
  key(k) {
    if (this.paused) { if (k === 'Escape' || k === 'Backspace' || k === 'p') { this.setPause(false); return true; } return; }
    if (k === 'Escape' || k === 'Backspace' || k === 'p') { if (this.ph !== 'win') this.setPause(true); return true; }
    this.idle = 0; if (/^[1-4]$/.test(k)) this.cast(+k - 1, true); else if (k === 'r' || k === 'R') this.ougi(true); else if (k === 'Enter' || k === ' ' || k === 'j' || k === 'J') this.tap(); return true;
  }
  setPause(on) { this.paused = on; this.app.focus = null; this.app.kbd = on ? this.app.kbd : false; }
  back() { this.setPause(!this.paused); }

  update(dt) {
    const a = this.app; this.pz = approach(this.pz, this.paused ? 1 : 0, 14, dt);
    if (this.paused) { a.zone('pgo', 720, 470, 480, 92, () => this.setPause(false), { group: 'p', first: true }); a.zone('pre', 720, 580, 480, 92, () => { this.paused = false; a.show('battle', {}); a.flash('#ffffff', .8, .5); }, { group: 'p' }); a.zone('pout', 720, 690, 480, 92, () => a.go('party', { dir: -1 }), { group: 'p' }); return; }
    this.bt += dt; this.idle += dt; const due = this.q.filter(q => q.t <= this.bt); if (due.length) { this.q = this.q.filter(q => q.t > this.bt); due.forEach(q => q.fn()); }
    if (this.cine) this.cineStep(dt); else this.direct(dt);
    if (this.mom) { this.mom.t += dt; if (this.mom.t >= this.mom.d) this.mom = null; } if (this.act) { this.act.t += dt; if (this.act.t > 1.15) this.act = null; }
    if (this.boss) { const b = this.boss; if (!this.cine) b.t += dt; if (b.t >= b.d) { b.fn(); this.boss = null; } }
    this.M.forEach(m => { for (let i = 0; i < 4; i++) if (m.cd[i] > 0 && !this.cine) { m.cd[i] -= dt; if (m.cd[i] <= 0) { m.cd[i] = 0; m.rd[i] = this.bt; } } if (m.og >= 100 && m.full < 0) { m.full = this.bt; if (m.i === 0) this.ogPop = this.bt; } if (m.og < 100) m.full = -9; if (m.say) { m.say.t += dt; if (m.say.t > m.say.d) m.say = null; } m.hpG = approach(m.hpG, m.hp, m.hpG > m.hp ? 2.4 : 9, dt); });
    this.hpS = approach(this.hpS, this.hp, this.ph === 'intro' ? 0 : 16, dt); if (this.ph === 'intro') this.hpS = BOSS.hp * E.inOutQuad(seg(this.pt, 2.95, .75)); this.hpG = this.hpG > this.hp ? Math.max(this.hp, this.hpG - Math.max(.45e6, (this.hpG - this.hp) * 2.2) * dt) : this.hp; this.modeS = approach(this.modeS, this.mode, 10, dt); this.linkS = approach(this.linkS, this.link, 9, dt);
    this.hits = this.hits.filter(h => this.bt - h.t0 < 1.0); this.fall = this.fall.filter(f => this.bt - f.t < 1.0); if (this.clear) this.clearT += dt;
    const flow = this.cine ? .4 : this.slow ? .22 : this.state === 'over' ? 2.2 : 1; this.skyT += dt * (this.clear && this.clearT < 1.9 ? lerp(9, 1.5, clamp(this.clearT / 1.9)) : flow); const tt = this.bt; this.lk.x = 1010 + Math.sin(tt * .53) * 92 + Math.sin(tt * 1.21 + 2) * 34; this.lk.y = 430 + Math.sin(tt * .71 + 1) * 42 + Math.sin(tt * 1.6) * 12;
    this.calm = approach(this.calm || 0, this.slow ? 1 : 0, 3.4, dt); this.heat = approach(this.heat || 0, this.state === 'over' ? 1 : 0, 3, dt); this.hudA = approach(this.hudA == null ? 0 : this.hudA, this.hud && !this.cine ? 1 : 0, this.cine ? 16 : 7, dt); const bossOn = this.hud && (!this.cine || this.cine.segs[this.cine.i].k === 'fin' && this.cine.t > CINE.fc - .15 || this.cine.segs[this.cine.i].k === 'og' && this.cine.segs[this.cine.i].n === 1 && this.cine.t > CINE.b1); this.bossA = approach(this.bossA == null ? 0 : this.bossA, bossOn ? 1 : 0, 12, dt);
    if (this.hud && this.hudA > .4 && !this.cine) { this.lead.ch.sk.forEach((s, i) => a.zone('k' + i, 1188 + i * 122, 890 - i * 18, 108, 128, () => { this.idle = 0; this.cast(i, true); }, { nofocus: true, group: 'k' })); a.zone('kr', 1700, 786, 190, 210, () => { this.idle = 0; this.ougi(true); }, { nofocus: true, group: 'k' }); a.zone('pz', 24, 24, 150, 54, () => this.setPause(true), { nofocus: true, group: 'k' }); }
  }
  skyNow() { let s = SKIES.volcano; if (this.calm > .003) s = mixSky(s, SKIES.calm, this.calm); if (this.heat > .003) s = mixSky(s, SKIES.inferno, this.heat); if (this.clear) s = SKIES.clear; return s; }
  fxNow() {
    const t = this.skyT, o = [], F = EL.fire, K = c => ({ uK0: vec(c.dk), uK1: vec(c.a), uK2: vec(c.l), uK3: [1, 1, 1] }); if (!this.clear) o.push({ name: 'ember', uT: this.bt * (this.slow ? .3 : 1), uP: this.heat, uA: .9, uC: [.5, .5], ...K(F) });
    if (this.mom && this.mom.k === 'intro') { const m = this.mom.t; o.push({ name: 'over', uT: this.bt, uP: .55 + .4 * Math.sin(m), uA: seg(m, .2, .5) * (1 - seg(m, 3.0, .5)), uC: [.5, .5], ...K(F) }); }
    const fq = this.cine && this.cine.segs[this.cine.i].k === 'fin' ? 1 - seg(this.cine.t, 0, CINE.fa + .1) : 1; if (this.heat * fq > .01 && !this.clear) o.push({ name: 'over', uT: this.bt, uP: .5 + .25 * Math.sin(this.bt * 2) + (this.mom && this.mom.k === 'over' ? .5 * (1 - this.mom.t / this.mom.d) : 0), uA: this.heat * fq, uC: [.5, .5], ...K(F) });
    if (this.calm > .01) o.push({ name: 'linkt', uT: this.bt * .8, uP: 0, uA: this.calm * .92, uC: [.5, .5], uL0: vec(EL[this.M[1].el].a), uL1: vec(EL[this.M[0].el].a), uL2: vec(EL[this.M[3].el].l), uL3: vec(EL[this.M[2].el].a) });
    const c = this.cine; if (c) { const s = c.segs[c.i]; if (s.k === 'og') { const B = s.n === 1 ? CINE.b1 : CINE.b2; if (c.t > B - .3) o.push({ name: s.m.el, uT: 2 + c.t * 1.2, uP: clamp((c.t - B + .1) / (s.n === 1 ? 1.25 : .95)), uA: s.n === 1 ? 1 - seg(c.t, s.d - .12, .12) * .0 : 1, uC: [s.n === 1 ? .52 : .5 + s.n * .035, .5], ...K(EL[s.m.el]) }); }
      if (s.k === 'fin') { const cc = EL[s.el]; if (c.t < CINE.fb) { if (c.t > CINE.fa - .05) o.push({ name: s.el, uT: 3 + c.t * 1.5, uP: clamp((c.t - CINE.fa) / 1.1 + .12), uA: 1, uC: [.5, .5], ...K(cc) }); } else { const p = (c.t - CINE.fb - .05) / 1.15; if (p < 1.05) o.push({ name: 'rift', uT: 2 + c.t, uP: clamp(p), uA: 1, uC: [.5, .5], uK0: vec('#1c0f2c'), uK1: vec('#4d1c3f'), uK2: vec('#8a2f38'), uK3: [1, 1, 1], uE0: vec(cc.a), uE1: vec(cc.l) }); if (p < .9) o.push({ name: s.el, uT: 3 + c.t * 1.5, uP: 1, uA: (1 - clamp(p / .5)) * .0, uC: [.5, .5], ...K(cc) }); } } }
    return o;
  }
  draw(g, L) { drawHud(this, g, L); drawMoment(this, g, L); if (this.cine) drawCine(this, g, L); if (this.pz > .01) drawPause(this, g, L); }
}
export { LAYER };
