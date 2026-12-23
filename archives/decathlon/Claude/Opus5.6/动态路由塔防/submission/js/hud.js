// 战斗界面：常驻信息、流量预报、节点状态、部署卡片、选中面板、提示
import { $, $$, el, setT, setH, cls, css, img, badge, clock, costHtml } from './dom.js';
import { icon } from './icons.js';
import { TOWERS, TOWER_ORDER, ITEMS, ITEM_ORDER, ENEMIES, RULES, TERRAIN, STATUS, towerStats } from './data.js';
import { ROUTE_COLORS } from './world.js';
import { ROLE_COLOR } from './view.js';

const ST_C = { reveal: '#93f0b4', shield: '#7ff5d6', encrypt: '#ff7ab4', slow: '#9ad8ff', trap: '#ffc04d', block: '#ffe3a8', storm: '#d9a0ff', charge: '#8fe8ff' };
const st = (id, extra = '') => { const s = STATUS.find(q => q.id === id); return `<span class="st" style="--c:${ST_C[id]}">${icon(s.icon)}${s.name}${extra}</span>`; };
// 塔的数值行，选中面板与图鉴共用；prev 给出时标出变化
export function statRows(type, d, prev) {
  const r = [], add = (k, v, u = '', pv) => { if (v == null) return; const ch = prev && pv !== v; r.push(`<div>${k}<b class="${ch ? 'up' : ''}">${v}${u}</b></div>`); };
  const p = prev || {}; add('最大生命', d.hp, '', p.hp);
  if (d.cap) add('阻挡容量', d.cap, '', p.cap); if (type === 'firewall') { add('还击伤害', d.dmg, d.sweep ? ' 横扫' : '', p.dmg === d.dmg && p.sweep !== d.sweep ? null : p.dmg); add('还击间隔', d.rate, ' 秒', p.rate); }
  if (d.lure) { add('引诱路程', d.lure, ' 格', p.lure); add('诱捕时长', d.trap, ' 秒', p.trap); if (d.vuln) add('受困增伤', '+' + Math.round(d.vuln * 100), '%'); if (d.thorn) add('反噬伤害', d.thorn); }
  if (type === 'interceptor') { add('伤害', d.dmg, '', p.dmg); add('攻击间隔', d.rate, ' 秒', p.rate); add('射程', d.range, ' 格', p.range); add('扇区', d.arc, '°', p.arc); if (d.slow) add('减速', Math.round((1 - d.slow) * 100), '%'); if (d.pierce) add('目标', '直线全部'); }
  if (type === 'sandbox') { add('引爆伤害', d.dmg, '', p.dmg); add('投放间隔', d.rate, ' 秒', p.rate); add('投放距离', d.range, ' 格', p.range); add('波及半径', d.splash, ' 格', p.splash); add('检测半径', d.detect, ' 格', p.detect); add('检测用时', d.scan, ' 秒', p.scan); if (d.zone) { add('隔离场', d.zone, ' 秒'); add('每秒伤害', d.zoneDps); } }
  if (type === 'repair') { add('每秒治疗', d.heal, '', p.heal); add('治疗目标', d.targets, ' 座', p.targets); add('覆盖半径', d.range, ' 格', p.range); add('冗余护盾', d.shield, '', p.shield); add('技能冷却', d.cd, ' 秒', p.cd); }
  if (type === 'gate' && d.regen) { add('自行恢复', d.regen, ' /秒'); add('失效闭锁', d.failClosed, ' 秒'); }
  return r.join('');
}

export class Hud {
  constructor(app, root) { this.app = app; this.root = root; this.toasts = []; this.t = 0; }
  build() {
    const card = (t, i) => { const d = TOWERS[t]; return `<div class="card" data-card="tower:${t}" style="--c:${ROLE_COLOR[t]}">${img(t)}<span class="role">${d.role}</span><span class="key">${d.key}</span><div class="nm"><span>${d.name}</span><span class="num co">${d.cost}</span></div></div>`; };
    const item = t => { const d = ITEMS[t], c = d.cost.intel ? ['intel', d.cost.intel] : ['compute', d.cost.compute]; return `<div class="card item" data-card="item:${t}" style="--c:${{ isolator: '#ffb54a', downgrade: '#ffcf70', backup: '#7ff5d6' }[t]}">${icon(t, 'big')}<span class="cdt">就绪</span><span class="key">${d.key}</span><span class="tg">${{ isolator: '投放：直通节点', downgrade: '投放：一片链路', backup: '投放：受损的塔' }[t]}</span><div class="cool" style="transform:scaleY(0)"></div><div class="cdn"></div><div class="nm"><span>${d.name}</span><span class="num co">${icon(c[0])}${c[1]}</span></div></div>`; };
    const h = this.el = el(`<div id="hud" class="in">
      <div class="tb">
        <div class="pane l"><div class="mapn"><b></b><span></span></div><div class="wv"><div class="a"></div><div class="b"></div></div><button class="btn call" data-act="call">${icon('next')}<span>立即迎战</span><span class="key">N</span></button></div>
        <div class="pane core" data-tip="中枢完整度。敌人进入出口时下降，归零即失败。">${icon('core')}<div><div class="t"><span>中枢完整度</span><b></b></div><div class="led">${'<i></i>'.repeat(20)}</div></div></div>
        <div class="pane r"><div class="rs c" data-tip="算力：开战后随时间增长，消灭敌人回收。用于部署、升级和备份还原。"><span class="res-c">${icon('compute')}</span><div><b class="res-c"></b><span class="inc"></span></div></div><div class="sep"></div><div class="rs i" data-tip="情报：每波结算、消灭重点威胁、交战中守住隔离节点获得。用于隔离节点、升级分支和情报道具。"><span class="res-i">${icon('intel')}</span><div><b class="res-i"></b><span>情报</span></div></div><div class="sep"></div>
        <div class="ctl"><button class="btn sq pz" data-act="pause" data-tip="暂停 / 继续（空格）"></button><div class="seg spd">${[1, 2, 3].map(n => `<button data-act="speed" data-arg="${n}">${n}×</button>`).join('')}</div><button class="btn sq mu" data-act="mute" data-tip="静音（M）"></button><button class="btn sq" data-act="menu" data-tip="系统菜单（Esc）">${icon('menu')}</button></div></div>
      </div>
      <div class="lc"><div class="pane"><div class="plate"><span>流量预报</span><small class="fct"></small></div><div class="fc"></div></div></div>
      <div class="pane lg"><div class="plate"><span>系统日志</span></div><div class="log"></div></div>
      <div class="rc"><div class="pane"><div class="plate"><span>交换节点</span><small class="ndt"></small></div><div class="nds"></div></div><div class="pane sel hide"><div class="plate"><span class="stt"></span><small class="sts2"></small></div><div class="bd"></div></div></div>
      <div class="bossbar pane hide"><div class="h"><b></b><div class="ph"></div><span class="v"></span></div><div class="bar foe"><i></i><i class="sh"></i></div></div>
      <div class="toasts"></div>
      <div class="dock"><div class="pane grp"><div class="gt"><span>链路与节点</span><b>地面</b></div><div class="cards">${TOWER_ORDER.slice(0, 3).map(card).join('')}</div></div><div class="pane grp"><div class="gt"><span>设备平台</span><b>高位</b></div><div class="cards">${TOWER_ORDER.slice(3).map(card).join('')}</div></div><div class="pane grp"><div class="gt"><span>应急道具</span><b>冷却制</b></div><div class="cards">${ITEM_ORDER.map(item).join('')}</div></div></div>
      <div class="pane gd hide"><div class="plate"><span>值守清单</span><small>首波之前</small></div><div class="gdl"></div></div>
      <div class="pausedtag hide">战斗已暂停 · 仍可部署、升级和使用道具</div>
      <div class="vh"><div class="hint">中键环绕 · Shift+中键平移 · 滚轮缩放</div><div style="display:flex;gap:.45rem"><button class="btn" data-act="bars" data-tip="显示全部生命与容量（V）">${icon('eye')}<span>详情</span></button><button class="btn" data-act="home" data-tip="回到默认视角（Home）">${icon('home')}<span>默认视角</span></button></div></div>
    </div>`);
    this.root.append(h); const q = s => $(s, h); this.r = { wa: q('.wv .a'), wb: q('.wv .b'), call: q('.call'), core: q('.core'), cv: q('.core b'), led: $$('.led i', h), c: q('.rs.c b'), i: q('.rs.i b'), rc: q('.rs.c'), ri: q('.rs.i'), pz: q('.pz'), mu: q('.mu'), spd: $$('.spd button', h), fc: q('.fc'), fct: q('.fct'), log: q('.log'), lg: q('.lg'), lc: q('.lc'), rcol: q('.rc'), nds: q('.nds'), ndt: q('.ndt'), sel: q('.sel'), selb: q('.sel .bd'), selt: q('.stt'), selt2: q('.sts2'), toasts: q('.toasts'), ptag: q('.pausedtag'), boss: q('.bossbar'), cards: $$('.card', h), bars: q('[data-act=bars]'), inc: q('.inc'), gd: q('.gd'), gdl: q('.gdl') };
    setT(q('.mapn b'), this.app.sim.map.name); setT(q('.mapn span'), this.app.sim.map.code.split(' / ')[0]); cls(this.el, 'low', !!this.app.sim.map.low); cls(this.el, 'air', this.app.sim.map.id === 'airgap'); this.encT = -99; this.labels(); this.toasts = []; this.selKey = null; this.slowT = 0; this.chg = {}; this.intros = []; this.intro = null; this.shown = new Set(); this.ban = null; this.lastI = 20; this.tick(0);
  }
  destroy() { this.el?.remove(); this.el = null; $('#labels').innerHTML = ''; this.lbs = []; this.banEl?.remove(); this.banEl = null; }
  labels() {
    const L = $('#labels'), g = this.app.sim.g; L.innerHTML = ''; this.lbs = [];
    for (const e of g.entries) { const d = el(`<div class="lb g${e.key}"><div>${badge(e.key)}<span>${e.name}</span></div></div>`); L.append(d); this.lbs.push([d, e.x, 1.75, e.y - 0.35]); }
    for (const e of g.exits) { const c = this.app.view.world.cores.find(o => o.key === e.key), d = el(`<div class="lb exit"><div>${badge(e.key, 'x')}<span>${e.name}</span></div></div>`); L.append(d); this.lbs.push([d, c?.x ?? e.x, 0.2, (c?.z ?? e.y) + 1.25]); }
  }

  // ---------- 事件 ----------
  events(evs) {
    const s = this.app.sim;
    for (const e of evs) switch (e.type) {
      case 'deny': break;
      case 'wave': this.banner(e.boss ? 'boss' : '', `第 ${e.n} 波 / 共 ${e.total} 波`, e.wave.title, e.wave.note, new Set(e.wave.groups.map(g => g.gate)).size === 3 && /洪峰/.test(e.wave.title)); break;
      case 'waveClear': this.toast(`第 ${e.n} 波已清空，算力 +${e.compute}，情报 +${e.intel}`, 'check', '#93f0b4'); break;
      case 'reroute': for (const k of e.changed) this.chg[k] = this.t + 3; if (this.app.mode !== 'demo' || true) this.toast(`路由收敛：入口 ${e.changed.join('、')} 改道`, 'map', '#ffc04d'); break;
      case 'open': this.toast(`${e.node.name}${{ dead: '守备被毁，旁路直通', isoDead: '隔离器被冲毁，旁路直通', expire: '隔离到期，恢复直通', remove: '恢复直通', residual: '闭锁结束，恢复直通' }[e.why] || '恢复直通'}`, 'node', '#93f0b4'); break;
      case 'residual': this.toast(`${e.node.name}失效闭锁，仍保持隔离`, 'lock', '#ff9a45'); break;
      case 'towerDead': this.toast(`${TOWERS[e.tower.type].name}被${e.enemy ? ENEMIES[e.enemy.type].name : ''}摧毁`, 'close', '#ff5262'); break;
      case 'encrypt': if (this.t - this.encT > 9) { this.encT = this.t; this.toast(`${TOWERS[e.tower.type].name}被加密，暂停工作`, 'lock', '#ff7ab4'); } break;
      case 'leak': this.toast(`${ENEMIES[e.enemy.type].name}进入${s.map.exits[e.exit].name}，完整度 −${e.dmg}`, 'core', '#ff5262'); this.r.core.classList.remove('shk'); void this.r.core.offsetWidth; this.r.core.classList.add('shk'); break;
      case 'warn': this.toast({ surge: '洪峰即将冲击，注意标记的目标', hole: '伪路由通告：标记的链路将形成黑洞', lock: '运维环即将被锁死，注意标记段', storm: '路由风暴正在聚集' }[e.warn.kind], 'storm', '#ff5262'); break;
      case 'phase': this.toast(`${ENEMIES[e.enemy.type].name}进入“${e.name}”阶段`, 'storm', '#ff5262'); break;
      case 'holeFail': this.toast('伪路由未能建立', 'check', '#93f0b4'); break;
      case 'reveal': if (e.enemy.type === 'trojan') this.meet('trojan'); break;
      case 'spawn': if (!e.enemy.disguised && !e.copy) this.meet(e.enemy.type); break;
      case 'nodeReady': this.toast(`${e.node.name}可以再次隔离`, 'node', '#a9bcbe'); break;
      case 'kill': if (e.enemy.boss) this.toast(`${ENEMIES[e.enemy.type].name}已清除`, 'check', '#93f0b4'); break;
    }
  }
  meet(t) { if (this.shown.has(t) || this.app.noIntro) return; this.shown.add(t); this.intros.push(t); }
  toast(text, ic = 'doc', c = '#5ce1c6') {
    if (!text || !this.el) return; const o = this.toasts.find(q => q.text === text && !q.out); if (o) { o.until = this.t + 2.6; return; }
    const d = el(`<div class="toast" style="--c:${c}">${icon(ic)}<span>${text}</span></div>`); this.r.toasts.prepend(d); this.toasts.unshift({ text, d, until: this.t + 2.8 }); const live = this.toasts.filter(q => !q.out); if (live.length > 3) { live[live.length - 1].until = 0; }
  }
  banner(kind, k, title, note, flood) { this.banEl?.remove(); this.banEl = el(`<div class="banner ${kind || (flood ? 'boss' : '')}"><div class="p"><span class="k">${k}</span><b>${title}</b></div><div class="n">${note}</div></div>`); this.el.append(this.banEl); this.banT = this.t + 3.4; }

  // ---------- 每帧 ----------
  tick(dt) {
    if (!this.el) return; this.t += dt; const app = this.app, s = app.sim, r = this.r;
    for (const [d, x, y, z] of this.lbs) { const p = app.cam.project(x, y, z); css(d, 'transform', `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`); css(d, 'opacity', p.on && p.y > 60 ? 1 : 0); }
    for (const q of this.toasts) if (!q.out && this.t > q.until) { q.out = this.t; q.d.classList.add('out'); } this.toasts = this.toasts.filter(q => { if (q.out && this.t - q.out > 0.3) { q.d.remove(); return false; } return true; });
    if (this.banEl && this.t > this.banT) { this.banEl.remove(); this.banEl = null; }
    // 常驻信息
    setT(r.c, Math.floor(s.compute)); setT(r.i, s.intel); setT(r.cv, `${s.integrity} / ${RULES.integrity}`); if (this.lastI !== s.integrity || dt === 0) { this.lastI = s.integrity; r.led.forEach((d, i) => cls(d, 'x', i >= s.integrity)); cls(r.core, 'low', s.integrity <= 6); cls(r.core, 'mid', s.integrity > 6 && s.integrity <= 12); }
    const N = s.waves.length, prep = s.phase === 'prep' || s.phase === 'break'; setH(r.wa, `第 <span class="num">${Math.max(1, s.wave + (prep ? 1 : 0))}</span> / ${N} 波`);
    const left = s.queue.length + s.enemies.filter(e => !e.dead).length; setT(r.wb, s.phase === 'prep' ? '布防阶段，准备好后开始' : s.phase === 'break' ? `${Math.ceil(s.timer)} 秒后到达` : s.phase === 'combat' ? `交战中，剩余 ${left} 个目标` : s.phase === 'won' ? '全部威胁已遏制' : '连接中断');
    cls(r.call, 'hide', !prep); cls(r.call, 'hot', s.phase === 'prep'); if (prep) setT($('span', r.call), s.phase === 'prep' ? '开始迎战' : `提前迎战 +${Math.round(s.timer * RULES.callBonus)}`);
    if (setH(r.pz, icon(app.paused ? 'play' : 'pause'))) cls(r.pz, 'pri', app.paused); setH(r.mu, icon(app.audio.muted ? 'mute' : 'sound')); r.spd.forEach((b, i) => cls(b, 'on', app.speed === i + 1)); cls(r.ptag, 'hide', !app.paused || app.mode !== 'battle'); cls(r.bars, 'pri', app.view.showAll);
    this.guide();
    setT(r.inc, s.phase === 'prep' ? '算力' : `算力 +${s.income}/秒`);
    for (const c of r.cards) { const [k, id] = c.dataset.card.split(':'); const cost = k === 'tower' ? { compute: TOWERS[id].cost, intel: id === 'gate' ? RULES.isolateIntel : 0 } : ITEMS[id].cost; const no = !!s.afford(cost); cls(c, 'no', no); cls(c.querySelector('.co'), 'poor', no); cls(c, 'on', app.input?.m?.kind === k && app.input.m.id === id); if (k === 'item') { const cd = s.itemCd[id]; setT(c.querySelector('.cdt'), cd > 0 ? '冷却中' : '就绪'); css(c.querySelector('.cool'), 'transform', `scaleY(${(cd / ITEMS[id].cd).toFixed(3)})`); setT(c.querySelector('.cdn'), cd > 0 ? Math.ceil(cd) : ''); } }
    this.slowT -= dt; if (this.slowT <= 0) { this.slowT = 0.15; this.forecast(); this.nodes(); this.logs(); } this.selection(); this.bossbar(); this.introTick();
  }
  introTick() {
    if (this.intro) { if (this.t > this.intro.until && !this.intro.out) { this.intro.out = true; this.intro.d.classList.add('out'); this.intro.gone = this.t + 0.3; } if (this.intro.out && this.t > this.intro.gone) { this.intro.d.remove(); this.intro = null;  } }
    else if (this.intros.length) { const t = this.intros.shift(), d = ENEMIES[t]; const n = el(`<div class="pane intro" data-act="closeIntro"><div class="plate"><span>${d.boss ? '首领现身' : '新威胁'}</span><small>点击收起</small></div><div class="bd">${img(t)}<div><h3>${d.name}</h3><span>${d.cls}</span></div><p>${d.desc}<br><b>应对</b> ${d.counter}</p></div></div>`); this.r.lc.append(n);  this.intro = { d: n, until: this.t + 9 }; }
  }
  closeIntro() { if (this.intro) this.intro.until = 0; }
  forecast() {
    const s = this.app.sim, r = this.r, fight = s.phase === 'combat' || s.phase === 'won' || s.phase === 'lost', wi = fight ? s.wave - 1 : s.wave, w = s.waves[wi]; setT(r.fct, fight ? '本波' : '下一波'); let h = '';
    for (const e of s.g.entries) {
      const k = e.key, rt = s.routes[k], tot = {}; for (const g of w?.groups || []) if (g.gate === k) tot[g.e] = (tot[g.e] || 0) + g.n; let left = null; if (fight) { left = {}; for (const q of s.queue) if (q.gate === k) left[q.e] = (left[q.e] || 0) + 1; for (const o of s.enemies) if (o.gate === k && !o.dead) { left[o.type] = (left[o.type] || 0) + 1; tot[o.type] = tot[o.type] || 0; } }
      const ks = Object.keys(tot); h += `<div class="fg g${k} ${this.chg[k] > this.t ? 'chg' : ''}"><div class="h">${badge(k)}${e.name}<span>${rt.exit === 'Y' ? '»' : '›'} <b>${rt.exit}</b> ${rt.path ? rt.path.length - 1 : '—'} 跳</span></div><div class="th">${ks.length ? ks.map(t => { const n = left ? left[t] || 0 : tot[t]; return `<span class="tc ${ENEMIES[t].boss ? 'boss' : ''} ${n ? '' : 'zero'}" data-tip="${ENEMIES[t].name} · ${ENEMIES[t].cls}">${img(t)}<b>×${n}</b></span>`; }).join('') : '仅业务流量'}</div></div>`;
    }
    const nx = s.waves[fight ? s.wave : s.wave + 1]; h += `<div class="nx">${nx ? `随后：<b>${nx.title}</b><br>${this.sum(nx)}` : fight || !w ? '没有后续波次' : '这是最后一波'}</div>`; setH(r.fc, h);
  }
  sum(w) { const o = {}; for (const g of w.groups) (o[g.gate] = o[g.gate] || new Set()).add(ENEMIES[g.e].name); return Object.keys(o).sort().map(k => `${k} ${[...o[k]].slice(0, 3).join('、')}${o[k].size > 3 ? '等' : ''}`).join('；'); }
  nodes() {
    const s = this.app.sim; let iso = 0; const h = s.nodes.map(n => { let c = '#5dffbe', t = '直通', bar = ''; if (n.by) iso++; if (n.by === 'tower') { c = '#ff9a45'; t = `${TOWERS[n.tower.type].name}隔离`; bar = n.tower.hp / n.tower.maxHp; } else if (n.by === 'isolator') { c = '#ffc04d'; t = `应急 ${Math.ceil(n.iso.t)} 秒`; bar = n.iso.hp / n.iso.maxHp; } else if (n.by === 'residual') { c = '#cfe3ea'; t = `闭锁 ${Math.ceil(n.resid)} 秒`; } else if (n.cool > 0) { c = '#9fb6d8'; t = `重新协商 ${Math.ceil(n.cool)} 秒`; } return `<button class="nd" data-act="node" data-arg="${n.cell}" style="--c:${c}"><i style="font-style:normal">${n.key}</i><b>${n.name}</b><span>${t}</span>${bar !== '' ? `<div class="bar"><i style="transform:scaleX(${bar.toFixed(2)});background:${bar < 0.35 ? '#ff5262' : c};width:100%;height:100%;clip-path:none"></i></div>` : ''}</button>`; }).join(''); if (!this.app.input?.pressing) setH(this.r.nds, h); setT(this.r.ndt, iso ? `${iso} 处隔离` : '全部直通');
  }
  logs() { setH(this.r.log, this.app.sim.log.filter(l => l.kind !== 'build').slice(-4).map(l => `<div class="${l.kind}"><time>${clock(l.time)}</time><span>${l.text}</span></div>`).join('') || '<div><time>0:00</time><span>守护进程已上线</span></div>'); }
  bossbar() {
    const b = this.app.sim.enemies.find(e => e.boss && !e.dead), r = this.r.boss; cls(r, 'hide', !b); cls(this.el, 'hasboss', !!b); if (!b) return; const d = ENEMIES[b.type]; setT($('b', r), d.name); setH($('.ph', r), d.phases.map((p, i) => `<span class="${i === b.phase ? 'on' : ''}">${p}</span>`).join('')); setT($('.v', r), `${Math.ceil(b.hp)} / ${b.maxHp}`); css($('.bar i', r), 'transform', `scaleX(${(b.hp / b.maxHp).toFixed(4)})`); css($('.bar i.sh', r), 'transform', 'scaleX(0)');
    if (this.bossId !== b.id) { this.bossId = b.id; $$('.bar em', r).forEach(e => e.remove()); for (const p of { puppet: [70, 35], mirage: [55], umbra: [72, 38] }[b.type]) $('.bar', r).append(el(`<em style="left:${p}%"></em>`)); }
  }

  // ---------- 布防阶段的值守清单 ----------
  guide() {
    const app = this.app, s = app.sim, g = s.g, show = app.mode === 'battle' && s.phase === 'prep' && !app.view.sel; cls(this.r.gd, 'hide', !show); if (!show) return; const m = app.input?.m; if (this.gdFor !== s) { this.gdFor = s; this.gdPrev = false; } if (m?.phase === 'confirm' || s.nodes.some(n => n.by)) this.gdPrev = true;
    const gates = [...new Set(s.waves[0].groups.map(q => q.gate))], hot = gates.every(k => s.routes[k].path.some(i => { const c = g.cells[i]; return s.towers.some(t => t.cell === i || (t.st.range && ['interceptor', 'sandbox'].includes(t.type) && Math.hypot(t.x - c.x, t.z - c.y) <= t.st.range)); }));
    const L = [[s.towers.some(t => t.type === 'interceptor'), '把拦截器放上平台，朝向对准来路'], [s.towers.some(t => t.onLink), '在链路上放防火墙或蜜罐，拦住来敌'], [hot, `首波从${gates.map(k => badge(k)).join('')}来，沿线要有火力`], [this.gdPrev, '把网闸拖到节点上，预览改道（可取消）']];
    setH(this.r.gdl, L.map(q => `<div class="${q[0] ? 'ok' : ''}"><i>${q[0] ? icon('check') : ''}</i><span>${q[1]}</span></div>`).join('') + `<p>${s.map.tip || ''}</p>`);
  }

  // ---------- 选中面板 ----------
  selection() {
    const app = this.app, s = app.sim, v = app.view, r = this.r; let q = v.sel; if (q?.tower?.dead || (q?.enemy && (q.enemy.dead || !s.enemies.includes(q.enemy)))) q = v.sel = null; cls(r.sel, 'hide', !q); if (!q) { this.selKey = null; return; }
    if (q.tower) this.selTower(q.tower); else if (q.enemy) this.selEnemy(q.enemy); else this.selCell(q.cell);
  }
  panel(key, title, sub, html) { if (this.selKey === key) return false; this.selKey = key; setT(this.r.selt, title); setT(this.r.selt2, sub); this.r.selb._h = null; this.r.selb.innerHTML = html; this.r.selb.scrollTop = 0; this.d = Object.fromEntries($$('[data-d]', this.r.selb).map(e => [e.dataset.d, e])); return true; }
  selTower(t) {
    const s = this.app.sim, D = TOWERS[t.type], b = t.st, sk = D.skill; const ups = t.level >= 2 ? [] : D.branches ? ['a', 'b'].map(k => [k, D.branches[k].name, D.upDesc[k], D.branches[k].up]) : [['', D.levels[1].name, D.upDesc[1], D.levels[1].up]];
    this.panel(`t${t.id}.${t.level}${t.branch}`, D.name, `${D.role}`, `<div class="hd">${img(t.level > 1 ? t.type + (t.branch ? '_' + t.branch : '_2') : t.type)}<div><h3>${b.name}</h3><span>${t.level} 级${t.level > 1 ? ' · 已满级' : ''}${t.node ? ` · ${s.nodeAt.get(t.cell).name}` : ''}</span></div></div>
      <div class="bar hp"><i data-d="hp"></i><i class="sh" data-d="sh"></i></div><div class="hpn"><span data-d="hpl">生命</span><b data-d="hpv"></b></div><div class="sts" data-d="st"></div>
      ${sk ? `<button class="btn sk" data-act="skill" data-arg="${t.id}"><i data-d="cd"></i>${icon(sk.icon)}<span data-d="skn">${sk.name}</span><span class="key">F</span></button>` : ''}
      ${ups.map(([k, n, ds, c], i) => `<button class="up" data-act="upgrade" data-arg="${t.id}:${k}" data-d="u${i}"><b>${D.branches ? '分支：' : '升级：'}${n}</b><span class="co">${costHtml(c)}</span><small>${ds}</small></button>`).join('')}
      <button class="btn red rmv" data-act="remove" data-arg="${t.id}">${icon('trash')}<span data-d="rf"></span><span class="key">X</span></button>
      ${sk ? `<p><b style="color:var(--amber)">${sk.name}</b> ${sk.desc(b)}</p>` : ''}<p>${D.desc(b)}${t.level > 1 ? `<br>${D.branches ? D.upDesc[t.branch] : D.upDesc[1]}` : ''}</p><div class="stats">${statRows(t.type, b)}<div>累计击杀<b data-d="k"></b></div><div>${t.type === 'repair' ? '累计治疗' : '累计伤害'}<b data-d="dm"></b></div></div>`);
    const d = this.d; css(d.hp, 'transform', `scaleX(${(t.hp / t.maxHp).toFixed(3)})`); css(d.hp, 'background', t.hp / t.maxHp < 0.35 ? '#ffb02e' : '#5ce1c6'); css(d.sh, 'transform', `scaleX(${t.shield > 0 ? (t.shield / Math.max(1, t.shieldMax)).toFixed(3) : 0})`); setT(d.hpv, `${Math.ceil(t.hp)} / ${t.maxHp}${t.shield > 0 ? `  +${Math.ceil(t.shield)} 护盾` : ''}`);
    const S = []; if (t.enc > 0) S.push(st('encrypt', ` ${t.enc.toFixed(1)}s`)); if (t.shield > 0) S.push(st('shield', ` ${t.shieldT.toFixed(1)}s`)); if (t.storm > 0) S.push(st('storm', ` ${t.storm.toFixed(1)}s`)); if (t.held.length) S.push(st('block', ` ${t.used}/${t.st.cap}`)); if (t.heal.length) S.push(`<span class="st" style="--c:#7ff5d6">${icon('backup')}治疗 ${t.heal.length} 座</span>`); setH(d.st, S.join(''));
    if (sk) { const w = s.canSkill(t); cls(d.cd.parentElement, 'off', !!w); css(d.cd, 'transform', `scaleX(${t.skillCd > 0 ? (1 - t.skillCd / b.cd).toFixed(3) : 0})`); setT(d.skn, t.enc > 0 ? `${sk.name}（被加密）` : t.skillCd > 0 ? `${sk.name}（${Math.ceil(t.skillCd)} 秒）` : `释放${sk.name}`); }
    ups.forEach(([, , , c], i) => cls(d['u' + i], 'off', !!s.afford(c))); setT(d.k, t.kills); setT(d.dm, Math.round(t.type === 'repair' ? t.healed : t.dmg)); setT(d.rf, `撤下，返还 ${s.refundOf(t)} 算力`);
  }
  selEnemy(e) {
    const s = this.app.sim, dis = e.disguised, d0 = ENEMIES[e.type];
    if (dis) this.panel(`e${e.id}d`, '封装数据包', '未经检测', `<div class="hd">${img('packet')}<div><h3>来源可疑</h3><span>入口 ${e.gate}</span></div></div><p>签名与正常业务流量一致，但行为特征异常。用沙箱检测、旧链路或阻挡让它显形。远程单体攻击目前不会选中它。</p><div class="sts" data-d="st"></div>`);
    else this.panel(`e${e.id}.${e.phase}`, d0.boss ? '首领' : '威胁目标', `入口 ${e.gate}`, `<div class="hd">${img(e.type)}<div><h3>${d0.name}</h3><span>${d0.cls}${d0.phases ? ` · ${d0.phases[e.phase]}` : ''}</span></div></div><div class="bar foe hp"><i data-d="hp"></i><i class="sh" data-d="sh"></i></div><div class="hpn"><span>生命</span><b data-d="hpv"></b></div><div class="sts" data-d="st"></div><div class="stats"><div>距出口<b data-d="rm"></b></div><div>速度<b>${d0.speed} 格/秒</b></div><div>阻挡占用<b>${d0.boss ? '不可阻挡' : d0.fly ? '飞行' : d0.weight}</b></div><div>${d0.ranged ? '远程伤害' : '攻塔伤害'}<b>${d0.ranged || d0.melee || '无'}</b></div><div>进入出口<b>−${d0.leak}</b></div><div>回收算力<b>${d0.bounty}</b></div></div><p>${d0.desc}</p><p style="color:var(--amber)">${d0.counter}</p>`);
    const d = this.d; if (d.hp) { css(d.hp, 'transform', `scaleX(${(e.hp / e.maxHp).toFixed(3)})`); css(d.sh, 'transform', `scaleX(${e.shield > 0 ? (e.shield / e.shieldMax).toFixed(3) : 0})`); setT(d.hpv, `${Math.ceil(e.hp)} / ${e.maxHp}${e.shield > 0 ? `  +${Math.ceil(e.shield)} 护盾` : ''}`); setT(d.rm, `${s.remain(e).toFixed(1)} 格 → ${e.fly ? e.exitKey : s.exitOf?.(e) || s.routes[e.gate].exit}`); }
    const S = []; if (e.scan > 0) S.push(`<span class="st" style="--c:#93f0b4">${icon('eye')}检测中 ${Math.round(e.scan * 100)}%</span>`); if (e.trap > 0) S.push(st('trap', ` ${e.trap.toFixed(1)}s`)); if (e.slow > 0 || s.isLegacy(s.physCell(e))) S.push(st('slow')); if (e.blockedBy) S.push(st('block')); if (e.shield > 0) S.push(st('shield')); if (e.lured && !e.blockedBy) S.push(`<span class="st" style="--c:#ffc04d">${icon('target')}被引诱</span>`); if (e.siege) S.push(`<span class="st" style="--c:#ff7a88">${icon('node')}冲击${e.siege.name}</span>`); if (d0.stealth && e.phase === 0) S.push(e.revealed > 0 ? st('reveal') : `<span class="st" style="--c:#c79aff">${icon('eye')}潜伏</span>`); setH(d.st, S.join(''));
  }
  selCell(i) {
    const s = this.app.sim, c = s.g.cells[i]; if (!c) return; const pass = Object.values(s.routes).filter(r => r.path?.includes(i)).map(r => r.key); const T = id => TERRAIN.find(t => t.id === id); let t = c.t === 'N' ? T('node') : c.t === 'P' ? T('platform') : c.pass && c.legacy ? T('legacy') : c.pass ? T('link') : T('obstacle'), name = c.name || t.name, sub = `${c.x}, ${c.y}`;
    if (c.t === 'E') t = { name: '入口', text: `${c.name}。敌人与业务流量从这里进入，不能部署。` }; if (c.t === 'O') t = { name: '出口', text: `${c.name}。敌人到达这里会降低中枢完整度，不能部署。` }; const n = c.t === 'N' ? s.nodeAt.get(i) : null, down = !c.legacy && s.isLegacy(i);
    this.panel(`c${i}`, '地块', sub, `<div class="hd">${icon(c.t === 'N' ? 'node' : c.t === 'P' ? 'gear' : c.t === 'E' ? 'next' : c.t === 'O' ? 'core' : c.pass ? 'map' : 'block')}<div><h3>${name}</h3><span>${t.name}</span></div></div><div class="sts" data-d="st"></div><p>${t.text}</p><p data-d="ps"></p>`);
    const S = []; if (n) S.push(`<span class="st" style="--c:${n.by ? '#ff9a45' : n.cool > 0 ? '#9fb6d8' : '#5dffbe'}">${icon('node')}${n.by === 'isolator' ? `应急隔离 ${Math.ceil(n.iso.t)}s · 耐久 ${Math.ceil(n.iso.hp)}` : n.by === 'residual' ? `失效闭锁 ${Math.ceil(n.resid)}s` : n.by ? '已隔离' : n.cool > 0 ? `重新协商 ${Math.ceil(n.cool)}s` : '直通'}</span>`); if (down) S.push(`<span class="st" style="--c:#ffc04d">${icon('downgrade')}协议降级生效</span>`); if (s.holes.some(h => h.cells.includes(i))) S.push(`<span class="st" style="--c:#ff5262">${icon('block')}当前不可通行</span>`); setH(this.d.st, S.join('')); setT(this.d.ps, c.pass ? pass.length ? `当前路线经过：入口 ${pass.join('、')}` : '当前没有路线经过' : '');
  }
}
