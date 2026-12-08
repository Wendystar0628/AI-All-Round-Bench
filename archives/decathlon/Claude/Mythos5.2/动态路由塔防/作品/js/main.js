// 主程序：界面、输入、主循环、导出接口
import * as THREE from 'three';
import { Game, DT } from './game.js';
import { MAP_DEFS, T, PASSABLE, buildMap } from './maps.js';
import { TOWERS, TOWER_ORDER, ENEMIES, BOSSES, ITEMS, ITEM_ORDER, STATUS, TERRAIN, makeWaves } from './data.js';
import { Renderer, ENTRY_COLORS } from './render.js';
import { buildTower, thumb } from './models.js';
import { Audio } from './audio.js';
import { icon } from './icons.js';
import { DEMOS, DemoRunner } from './demo.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, html) => { const d = document.createElement(tag); if (cls) d.className = cls; if (html !== undefined) d.innerHTML = html; return d; };
const fmtT = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const ENTRY_CSS = { A: '#3ce8ff', B: '#7dff6a', C: '#ffd23c' };

class App {
  constructor() {
    this.audio = new Audio(); this.R = new Renderer($('#view')); this.speed = 1; this.paused = false; this.game = null; this.sel = null; this.drag = null; this.logs = [];
    this.exporting = false; this.demo = null;
    this.buildHud(); this.bindInput(); this.showMenu();
    this.last = performance.now(); requestAnimationFrame(t => this.loop(t));
    const unlock = () => { this.audio.start(); if (!this.game && this.audio.mapIdx !== 3) this.audio.setMap(3); }; window.addEventListener('pointerdown', unlock); window.addEventListener('keydown', unlock);
  }
  // ================= 对局 =================
  wipe(text) { if (this.exporting) return; const d = el('div', 'wipe', `<div class="wt">${text || ''}</div>`); $('#app').appendChild(d); setTimeout(() => d.remove(), 1300); }
  startMap(mi) {
    this.wipe('接入防区 · ' + MAP_DEFS[mi].name); this.closeOverlays(); this.game = new Game(mi); this.R.loadMap(this.game); this.sel = null; this.selRing(); this.logs = []; this.speed = 1; this.paused = false;
    this.audio.setMap(mi); this.R.labels.style.visibility = ''; $('#hud').classList.remove('hidden'); $('#menu').classList.add('hidden');
    $('#mapname').innerHTML = `<b>${MAP_DEFS[mi].name}</b><span>${MAP_DEFS[mi].sub}</span>`;
    this.log('INFO', `守护进程已接管 ${MAP_DEFS[mi].name}。入口：${this.game.map.entries.map(e => e.key + ' ' + e.name).join('、')}。`);
    this.log('INFO', `中枢：${this.game.map.exits.map(e => e.name).join('、')}。15 秒后第一波流量抵达。`);
    this.buildDeploy(); this.uiPad(); this.R.defaultView(); this.updateHud(true); this.panel();
    const tips = ['把底部卡片拖到地图上部署；拖到交换节点上会预览各入口的新路线', '隔离节点要消耗情报；守住被隔离的节点也会产出情报', '中键拖动环绕、Shift+中键平移、滚轮缩放，H 回到默认视角'];
    tips.forEach((t, i) => setTimeout(() => { if (this.game && this.game.mi === mi && !this.demo) this.toast('提示：' + t); }, 600 + i * 2200));
  }
  restart() { if (this.demo) { this.stopDemo(); return; } if (this.game) this.startMap(this.game.mi); }
  // ================= HUD =================
  buildHud() {
    $('#res-compute .ic').innerHTML = icon('compute'); $('#res-intel .ic').innerHTML = icon('intel'); $('#res-core .ic').innerHTML = icon('core'); $('#res-wave .ic').innerHTML = icon('wave');
    $('#btn-pause').innerHTML = icon('pause'); $('#btn-view').innerHTML = icon('view'); $('#btn-book').innerHTML = icon('book'); $('#btn-sound').innerHTML = icon('sound'); $('#btn-menu').innerHTML = icon('menu');
    $('#btn-pause').onclick = () => this.togglePause();
    document.querySelectorAll('.spd').forEach(b => b.onclick = () => { this.setSpeed(+b.dataset.s); });
    $('#btn-view').onclick = () => { this.R.defaultView(); this.audio.play('click'); };
    $('#btn-book').onclick = () => this.showBook();
    $('#btn-sound').onclick = () => { const m = this.audio.toggleMute(); $('#btn-sound').innerHTML = icon(m ? 'mute' : 'sound'); };
    $('#btn-menu').onclick = () => this.showPauseMenu();
    $('#btn-next').onclick = () => { if (this.game && !this.game.waveActive) { this.game.startWave(); this.audio.play('click'); } };
  }
  setSpeed(s) { this.speed = s; this.paused = false; this.audio.play('click'); this.updateHud(true); }
  togglePause() { this.paused = !this.paused; this.audio.play('click'); this.updateHud(true); }
  buildDeploy() {
    const bar = $('#deploy'); bar.innerHTML = '';
    const groups = [['阻挡 · 隔离', ['firewall', 'honeypot', 'gate']], ['远程 · 支援', ['interceptor', 'sandbox', 'repair']]];
    for (const [title, list] of groups) {
      const g = el('div', 'dgroup'); g.appendChild(el('div', 'dgt', title));
      const row = el('div', 'drow');
      for (const k of list) {
        const d = TOWERS[k]; const c = el('div', 'card tower-card', `<div class="cic" style="color:${d.color}">${icon(k)}</div><div class="cname">${d.name}</div><div class="crole">${d.role}</div><div class="ccost">${icon('compute')}${d.cost}${d.nodeIntel ? `<span class="ci">+${d.nodeIntel}${icon('intel')}</span>` : ''}</div>`);
        c.dataset.kind = 'tower'; c.dataset.key = k; c.style.setProperty('--c', d.color);
        c.addEventListener('pointerenter', () => this.cardTip(c, 'tower', k)); c.addEventListener('pointerleave', () => $('#cardtip').classList.add('hidden'));
        c.addEventListener('pointerdown', (ev) => { if (ev.button === 0) this.beginDrag('tower', k, ev.clientX, ev.clientY); });
        c.addEventListener('pointerenter', () => this.audio.play('hover'));
        row.appendChild(c);
      }
      g.appendChild(row); bar.appendChild(g);
    }
    const ig = el('div', 'dgroup items'); ig.appendChild(el('div', 'dgt', '道具'));
    const row = el('div', 'drow');
    for (const k of ITEM_ORDER) {
      const it = ITEMS[k]; const where = { isolator: '投放：直通的交换节点', downgrade: '投放：链路（半径 2）', restore: '投放：己方塔' }[k];
      const c = el('div', 'card item-card', `<div class="cic">${icon(k)}</div><div class="cname">${it.name}</div><div class="cwhere">${where}</div><div class="ccost">${icon(it.res === 'intel' ? 'intel' : 'compute')}${it.cost}<span class="ccd">冷却 ${it.cd}s</span></div><div class="cdmask"></div>`);
      c.dataset.kind = 'item'; c.dataset.key = k; c.addEventListener('pointerenter', () => this.cardTip(c, 'item', k)); c.addEventListener('pointerleave', () => $('#cardtip').classList.add('hidden'));
      c.addEventListener('pointerdown', (ev) => { if (ev.button === 0) this.beginDrag('item', k, ev.clientX, ev.clientY); });
      c.addEventListener('pointerenter', () => this.audio.play('hover'));
      row.appendChild(c);
    }
    ig.appendChild(row); bar.appendChild(ig);
  }
  cardTip(c, kind, k) {
    const tip = $('#cardtip'); if (this.drag) return; let html = '';
    if (kind === 'tower') { const d = TOWERS[k]; const where = d.place.map(p => ({ link: '链路', node: '交换节点（隔离）', plat: '设备平台' }[p])).join(' / ');
      html = `<div class="ctn" style="color:${d.color}">${d.name}<span>${d.role}</span></div><div class="ctk"><span>部署</span>${where}</div><div class="ctk"><span>消耗</span>${d.cost} 算力${d.nodeIntel ? '（放在节点上另需 1 情报）' : ''}</div><div class="ctk"><span>耐久</span>${d.hp}</div><div class="ctd">${d.desc}</div>${d.up2 ? `<div class="ctu">▲ ${d.up2}</div>` : ''}${d.branches ? Object.values(d.branches).map(b => `<div class="ctu">◆ ${b.name}：${b.desc}</div>`).join('') : ''}${d.skill ? `<div class="ctu sk">★ 技能「${d.skill.name}」：${d.skill.desc}</div>` : ''}<div class="cth">拖到地图上部署${k === 'interceptor' ? '，松开后设定朝向' : ''}</div>`; }
    else { const d = ITEMS[k]; html = `<div class="ctn" style="color:#ffb050">${d.name}<span>道具</span></div><div class="ctk"><span>消耗</span>${d.cost} ${d.res === 'intel' ? '情报' : '算力'} · 冷却 ${d.cd} 秒</div><div class="ctd">${d.desc}</div><div class="cth">拖到目标位置，确认前可预览影响范围</div>`; }
    tip.innerHTML = html; tip.classList.remove('hidden'); const r = c.getBoundingClientRect(); tip.style.left = Math.min(window.innerWidth - tip.offsetWidth - 8, Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2)) + 'px'; tip.style.top = (r.top - tip.offsetHeight - 10) + 'px';
  }  updateHud(force) {
    const g = this.game; if (!g) return;
    const now = performance.now(); if (!force && now - (this.hudT || 0) < 90) return; this.hudT = now; this.audio.intense = g.enemies.some(e => e.boss && e.alive);
    $('#res-compute .v').textContent = Math.floor(g.compute); $('#res-intel .v').textContent = g.intel;
    $('#res-core .v').textContent = Math.ceil(g.integrity) + '%'; $('#res-core .barf').style.width = g.integrity + '%'; $('#res-core').classList.toggle('low', g.integrity < 35);
    $('#res-wave .v').textContent = `${Math.max(0, g.wave + 1)} / ${g.waves.length}`;
    $('#res-wave .sub').textContent = g.waveActive ? `交战中 · 剩余 ${g.enemies.filter(e => e.alive).length + g.spawns.length}` : g.wave >= g.waves.length - 1 ? '全部波次' : `下一波 ${Math.ceil(g.countdown)}s`;
    $('#btn-next').disabled = g.waveActive || g.wave >= g.waves.length - 1;
    $('#btn-next').textContent = g.waveActive ? '交战中' : `立即呼叫（+${Math.round(Math.max(0, g.countdown) * 1.5)} 算力）`;
    $('#btn-pause').innerHTML = icon(this.paused ? 'play' : 'pause'); $('#btn-pause').classList.toggle('on', this.paused);
    document.querySelectorAll('.spd').forEach(b => b.classList.toggle('on', !this.paused && +b.dataset.s === this.speed));
    $('#speedtag').textContent = this.paused ? '已暂停' : `${this.speed}× 速度`;
    $('#clock').textContent = fmtT(g.t);
    // 卡片可用状态
    document.querySelectorAll('.tower-card').forEach(c => { const d = TOWERS[c.dataset.key]; c.classList.toggle('poor', g.compute < d.cost); });
    document.querySelectorAll('.item-card').forEach(c => { const k = c.dataset.key, it = ITEMS[k]; const cd = g.itemCd[k]; c.querySelector('.cdmask').style.height = (cd / it.cd * 100) + '%'; c.querySelector('.cdmask').textContent = cd > 0 ? Math.ceil(cd) + 's' : ''; c.classList.toggle('poor', (it.res === 'intel' ? g.intel : g.compute) < it.cost || cd > 0); });
    this.forecast(); if (this.sel) this.panel();
  }
  forecast() {
    const g = this.game; const wi = g.waveActive ? g.wave : g.wave + 1; const w = g.waves[wi]; const box = $('#forecast .body');
    const key = wi + ':' + g.waveActive; if (this.fcKey === key) return; this.fcKey = key;
    if (!w) { box.innerHTML = '<div class="fc-none">所有已知威胁均已处置。</div>'; return; }
    let html = `<div class="fc-head">${g.waveActive ? '当前' : '下一波'} · 第 ${wi + 1} 波 ${w.label ? `<span class="tag ${w.boss ? 'boss' : w.flood ? 'flood' : 'new'}">${w.label}</span>` : ''}</div>`;
    for (const e of g.map.entries) {
      const gs = w.groups.filter(x => x.entry === e.key); if (!gs.length) { html += `<div class="fc-row"><span class="ek" style="--c:${ENTRY_CSS[e.key]}">${e.key}</span><span class="en">${e.name}</span><span class="fc-q">静默</span></div>`; continue; }
      const agg = {}; for (const x of gs) agg[x.type] = (agg[x.type] || 0) + x.count;
      html += `<div class="fc-row"><span class="ek" style="--c:${ENTRY_CSS[e.key]}">${e.key}</span><span class="en">${e.name}</span><span class="fc-list">${Object.entries(agg).map(([t, n]) => `<span class="fc-e ${BOSSES[t] ? 'boss' : ''}" title="${(BOSSES[t] || ENEMIES[t]).name}" style="color:${(BOSSES[t] || ENEMIES[t]).color}">${icon(t)}<b>${BOSSES[t] ? BOSSES[t].name : '×' + n}</b></span>`).join('')}</span></div>`;
    }
    const r = g.routes.map(rt => `<span class="ek" style="--c:${ENTRY_CSS[rt.key]}">${rt.key}</span>→${rt.exit || '—'}`).join(' ');
    html += `<div class="fc-route">当前路由：${r}</div><div class="fc-legend"><i class="lg-pv"></i>预览路线 <i class="lg-old"></i>刚被替换的旧路线 <i class="lg-node"></i>直通 <i class="lg-iso"></i>隔离</div>`;
    box.innerHTML = html;
  }
  log(level, msg) {
    const g = this.game; const t = g ? fmtT(g.t) : '00:00'; this.logs.push({ level, msg, t }); if (this.logs.length > 7) this.logs.shift();
    $('#syslog').innerHTML = this.logs.map(l => `<div class="ll ${l.level}"><span class="lt">[${l.t}]</span><span class="lv">${l.level}</span>${l.msg}</div>`).join('');
  }
  toast(msg, kind = '') { const t = el('div', 'toast ' + kind, msg); $('#toasts').appendChild(t); setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3200); while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove(); }
  // ================= 事件 =================
  handleEvents() {
    const g = this.game; const A = this.audio;
    const evs = g.events.splice(0); for (const ev of evs) { try { this.handleEvent(ev, g, A); } catch (err) { console.warn('event', ev.type, err); } }
  }
  handleEvent(ev, g, A) {
    {
      this.R.onEvent(ev, g);
      const E = ev.e; const name = E ? (E.boss ? BOSSES[E.type].name : ENEMIES[E.type].name) : '';
      switch (ev.type) {
        case 'wave': A.play(ev.wave.boss ? 'alarm' : 'wave'); this.log(ev.wave.flood ? 'CRIT' : 'WARN', `第 ${ev.n} 波流量抵达${ev.wave.label ? '：' + ev.wave.label : ''}。`); this.toast(`第 ${ev.n} 波 ${ev.wave.label || '流量抵达'}`, ev.wave.flood || ev.wave.boss ? 'crit' : 'warn'); if (ev.wave.flood) this.toast('洪峰：三个入口同时大量出兵！', 'crit'); break;
        case 'newenemy': this.toast(`<span class="ti" style="color:${ENEMIES[ev.type].color}">${icon(ev.type)}</span>新威胁登场：${ENEMIES[ev.type].name} — ${ENEMIES[ev.type].desc.slice(0, 34)}…`, 'new'); this.log('WARN', `威胁档案已更新：${ENEMIES[ev.type].name}。`); break;
        case 'bosswarn': this.toast(`高危告警：${BOSSES[ev.boss].name}（${BOSSES[ev.boss].title}）正在接近`, 'crit'); break;
        case 'boss': A.play('boss'); this.log('CRIT', `${name} 已进入战场。`); this.bossBanner(E); break;
        case 'phase': A.play('phase'); this.toast(`${name} · ${ev.name}`, 'crit'); this.log('CRIT', `${name} 阶段变化：${ev.name}。`); break;
        case 'bosswarnfx': A.play('warn'); this.toast(`预警：${name} 即将发动「${ev.name}」`, 'crit'); this.log('CRIT', `${name} 预警：${ev.name}（2.5 秒后生效，位置已标红）。`); break;
        case 'holeon': A.play('hole'); this.log('CRIT', `${ev.hole.name} 生效：相关链路暂时不可通行。`); break;
        case 'holeoff': this.log('INFO', `${ev.hole.kind === 'lock' ? '运维环锁死' : '路由黑洞'} 已消退，链路恢复。`); break;
        case 'surge': A.play('surge'); break;
        case 'storm': A.play('surge'); this.log('WARN', '路由风暴：附近设备护盾被清除。'); break;
        case 'swarm': A.play('replicate'); this.log('WARN', `${name} 释放了一批新的感染体。`); break;
        case 'place': A.play('place'); this.log('INFO', `部署 ${TOWERS[ev.tower.type].name} @(${ev.tower.x},${ev.tower.y})。`); break;
        case 'upgrade': A.play('upgrade'); { const t = ev.tower, d = TOWERS[t.type]; this.log('INFO', `${d.name} 升级到 2 级${t.branch ? '「' + d.branches[t.branch].name + '」' : ''}。`); } break;
        case 'sell': A.play('sell'); this.log('INFO', `撤下 ${TOWERS[ev.tower.type].name}，返还 ${ev.refund} 算力。`); break;
        case 'deny': A.play('deny'); this.toast('操作被拒绝：' + ev.why, 'deny'); break;
        case 'isolate': A.play('isolate'); this.log('WARN', `${g.nodes[ev.node].name} 已隔离${ev.iso ? '（应急隔离器）' : ''}，路由重新收敛。`); break;
        case 'bypass': A.play('bypass'); this.log(ev.destroyed ? 'CRIT' : 'INFO', `${g.nodes[ev.node].name} ${ev.destroyed ? '的隔离被冲垮' : '解除隔离'}，设备旁路直通；6 秒内不能再次隔离。`); if (ev.destroyed) this.toast(`${g.nodes[ev.node].name} 被冲垮，旁路直通`, 'crit'); break;
        case 'reroute': A.play('reroute'); { const ks = g.routes.filter((r, k) => ev.changed[k]).map(r => `${r.key}→${r.exit}`); if (ks.length) { this.log('WARN', `路由收敛：${ks.join('、')} 路线改变。`); this.toast(`路线改变：${ks.join('、')}`, 'route'); } } this.fcKey = ''; break;
        case 'destroyed': A.play('destroyed'); this.log('CRIT', `${TOWERS[ev.tower.type].name} @(${ev.tower.x},${ev.tower.y}) 被摧毁。`); if (this.sel && this.sel.kind === 'tower' && this.sel.id === ev.tower.id) this.select(null); break;
        case 'leak': A.play('leak'); this.log('CRIT', `${name} 抵达 ${ev.exit}，中枢完整度 ${Math.ceil(g.integrity)}%。`); break;
        case 'kill': A.play('kill'); if (E.boss) { this.toast(`${name} 已清除！`, 'good'); this.log('INFO', `${name} 已清除，获得 3 情报。`); } break;
        case 'tshot': { const t = ev.tower; A.play(t.type === 'interceptor' ? (t.branch === 'A' ? 'beam' : 'shot') : t.type === 'sandbox' ? 'lob' : 'fw'); break; }
        case 'boom': A.play('boom'); break;
        case 'melee': A.play('melee'); break;
        case 'nodehit': A.play('nodehit'); break;
        case 'eshot': A.play('eshot'); break;
        case 'encrypt': A.play('encrypt'); break;
        case 'thit': A.play('hurt'); break;
        case 'reorient': A.play('upgrade'); this.log('INFO', `拦截器 @(${ev.tower.x},${ev.tower.y}) 调整朝向为${['东', '南', '西', '北'][ev.tower.facing]}，重新校准中。`); break;
        case 'skill': A.play(ev.tower.type === 'repair' ? 'skill' : 'trap'); this.log('INFO', `${TOWERS[ev.tower.type].name} 释放「${ev.name}」。`); break;
        case 'item': A.play('item'); this.log('INFO', `使用道具：${ITEMS[ev.k].name}。`); break;
        case 'payload': A.play('payload'); this.log('WARN', '未显形的木马被范围攻击消灭，释放了载荷！'); break;
        case 'replicate': A.play('replicate'); break;
        case 'reveal': A.play('reveal'); break;
        case 'hold': this.log('INFO', `持续守住 ${g.nodes[ev.node].name}，获得 1 情报。`); A.play('clear'); break;
        case 'waveclear': A.play('clear'); this.log('INFO', `第 ${ev.n} 波已处置，获得 1 情报与算力补给。`); break;
        case 'floodseek': this.log('WARN', `洪泛团偏离路线，冲向 ${g.nodes[ev.node].name}。`); break;
        case 'early': this.log('INFO', `提前呼叫下一波，获得 ${ev.bonus} 算力。`); break;
        case 'win': A.play('win'); setTimeout(() => this.showReport(true), 1200); break;
        case 'lose': A.play('lose'); setTimeout(() => this.showReport(false), 1200); break;
      }
    }
  }
  bossBanner(e) { const b = BOSSES[e.type]; const d = el('div', 'bossbanner', `<div class="bi" style="color:${b.color}">${icon(e.type)}</div><div><div class="bt">${b.title}</div><div class="bn">${b.name}</div><div class="bd">${b.desc}</div></div>`); $('#app').appendChild(d); setTimeout(() => d.classList.add('out'), 4200); setTimeout(() => d.remove(), 5000); }
  // ================= 输入 =================
  bindInput() {
    const cv = this.R.renderer.domElement; this.mouse = { x: 0, y: 0 };
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      if (this.demo && !this.exporting) return;
      if (e.button === 1) { e.preventDefault(); this.camDrag = { x: e.clientX, y: e.clientY, pan: e.shiftKey }; cv.setPointerCapture(e.pointerId); return; }
      if (e.button === 0) { if (this.facing) { this.confirmFacing(); return; } if (this.placing) { this.dragEnd(e.clientX, e.clientY); return; } this.clickMap(e.clientX, e.clientY); }
      if (e.button === 2) { this.cancelDrag(); }
    });
    window.addEventListener('pointermove', (e) => {
      this.mouse = { x: e.clientX, y: e.clientY };
      if (this.camDrag) { const dx = e.clientX - this.camDrag.x, dy = e.clientY - this.camDrag.y; this.camDrag.x = e.clientX; this.camDrag.y = e.clientY; const c = this.R.cam;
        if (this.camDrag.pan || e.shiftKey) { const s = c.dist * 0.0016; const right = new THREE.Vector3(Math.cos(c.yaw), 0, -Math.sin(c.yaw)); const fwd = new THREE.Vector3(-Math.sin(c.yaw), 0, -Math.cos(c.yaw)); c.target.addScaledVector(right, -dx * s).addScaledVector(fwd, dy * s); }
        else { c.yaw -= dx * 0.006; c.pitch = Math.max(0.2, Math.min(1.45, c.pitch + dy * 0.005)); } return; }
      if (this.demo && !this.exporting) return;
      if (this.drag || this.placing) this.dragMove(e.clientX, e.clientY);
      if (this.game && e.target === cv && !this.drag && !this.facing) { const p = this.R.pick(e.clientX, e.clientY); this.R.setHover(p); } else this.R.setHover(null);
      if (this.facing) this.facingMove(e.clientX, e.clientY);
    });
    window.addEventListener('pointerup', (e) => {
      if (e.button === 1) { this.camDrag = null; return; }
      if (this.demo && !this.exporting) return;
      if (e.button === 0 && this.drag && !this.placing) { const moved = Math.hypot(e.clientX - this.drag.sx, e.clientY - this.drag.sy) > 12; if (moved) this.dragEnd(e.clientX, e.clientY); else { this.placing = true; this.dragMove(e.clientX, e.clientY); } }
    });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const c = this.R.cam; c.dist = Math.max(4, Math.min(this.R.fitDist * 1.8, c.dist * (e.deltaY > 0 ? 1.1 : 0.9))); }, { passive: false });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { if (this.demo) { this.stopDemo(); return; } if (this.drag || this.facing) this.cancelDrag(); else if (!$('#overlay').classList.contains('hidden')) this.closeOverlays(); else if (this.game) this.showPauseMenu(); }
      if (!this.game || this.demo) return;
      if (e.code === 'Space') { e.preventDefault(); this.togglePause(); }
      if (e.key === 'Home' || e.key === 'h' || e.key === 'H') this.R.defaultView();
      if (e.key === '1') this.setSpeed(1); if (e.key === '2') this.setSpeed(2); if (e.key === '3') this.setSpeed(3);
      if (e.key === 'n' || e.key === 'N') $('#btn-next').click();
    });
  }
  // ---- 拖放部署 ----
  beginDrag(kind, key, x, y) {
    if (!this.game) return; this.cancelDrag(); this.audio.play('click');
    this.drag = { kind, key, sx: x, sy: y, cell: null }; this.placing = false; $('#cardtip').classList.add('hidden');
    const gh = $('#dragghost'); gh.innerHTML = icon(key); gh.classList.remove('hidden'); gh.style.color = kind === 'tower' ? TOWERS[key].color : '#ffb050';
    document.querySelectorAll('.card').forEach(c => c.classList.toggle('active', c.dataset.key === key));
    this.dragMove(x, y);
  }
  dragMove(x, y) {
    const d = this.drag; if (!d) return; const gh = $('#dragghost'); gh.style.transform = `translate(${x}px,${y}px)`;
    const p = this.R.pick(x, y); const g = this.game;
    const bar = $('#deploy').getBoundingClientRect(); const overBar = y > bar.top - 4;
    if (!p || overBar) { d.cell = null; this.clearGhost(); this.R.setPreview(null); this.hint(''); return; }
    if (d.cell && d.cell.x === p.x && d.cell.y === p.y) return;
    d.cell = p; let res;
    if (d.kind === 'tower') res = g.canPlace(d.key, p.x, p.y); else res = g.canItem(d.key, p.x, p.y);
    d.res = res;
    this.showGhost(d, p, res);
    if (res.pv) this.R.setPreview(res.pv); else if (res.cut) this.R.setPreview({ routes: [], changed: [], cut: res.cut }); else this.R.setPreview(null);
    let h = res.ok || this.quietDeny ? '' : `<span class="bad">✕ ${res.why}</span>`;
    if (res.ok && res.pv) { const ch = res.pv.routes.map((r, k) => [r, k]).filter(([r, k]) => res.pv.changed[k]); h = ch.length ? `预览：${ch.map(([r, k]) => `<b style="color:${ENTRY_CSS[r.key]}">${r.key}</b> → ${r.exit}（${g.routes[k].cells.length - 1} → ${r.cells.length - 1} 格）`).join('，')}（白色虚线为新路线）` : '预览：各入口路线不变'; }
    if (res.ok && d.kind === 'tower' && d.key === 'interceptor') h = '松开后移动鼠标设定朝向，左键确认，右键取消';
    if (res.ok && d.kind === 'item') h = (h ? h + ' · ' : '') + `${ITEMS[d.key].name}：${{ isolator: '临时隔离此节点 15 秒', downgrade: '橙色区域内链路降级为旧协议 12 秒', restore: '恢复 50% 生命并解除加密' }[d.key]}`;
    this.hint(h);
  }
  showGhost(d, p, res) {
    this.clearGhost(); const R = this.R, g = this.game; const grp = new THREE.Group(); const top = R.cellTop(p.x, p.y); grp.position.copy(R.wp(p.x, p.y, top));
    const col = res.ok ? 0x60ffd0 : 0xff3050;
    const tile = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, depthWrite: false })); tile.rotation.x = -Math.PI / 2; tile.position.y = 0.03; grp.add(tile);
    if (d.kind === 'tower') {
      const m = buildTower({ type: d.key, level: 1, facing: 0 }); m.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.55; o.castShadow = false; } }); grp.add(m);
      const def = TOWERS[d.key]; const rr = (r, c, o = 0.18) => { const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.04, r, 64), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; grp.add(ring); const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 64), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o * 0.4, depthWrite: false })); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.05; grp.add(disc); };
      if (d.key === 'interceptor') rr(def.range, 0x8ef0ff, 0.1);
      if (d.key === 'sandbox') { rr(def.range, 0xc8a0ff); rr(def.detect, 0xffe14d, 0.05); }
      if (d.key === 'repair') rr(def.range, 0x6dffa8);
      if (d.key === 'honeypot') rr(def.lure, 0xffc94a);
      if (d.key === 'firewall' || d.key === 'gate') rr(g.cellType(p.x, p.y) === T.NODE ? 1.3 : 0.6, 0x5cf2ff);
    } else if (d.key === 'downgrade' && res.cells) {
      for (const c of res.cells) { const x = c % g.map.w, y = (c / g.map.w) | 0; const m = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.96), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.45, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x - p.x, 0.07 - top + 0.04, y - p.y); grp.add(m); }
    } else if (d.key === 'isolator') { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.3, 4, 10), new THREE.MeshBasicMaterial({ color: 0xb080ff, transparent: true, opacity: 0.6 })); m.position.y = 0.45; grp.add(m); }
    else if (d.key === 'restore') { const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.58, 48), new THREE.MeshBasicMaterial({ color: 0x6dffa8, transparent: true, opacity: 0.8, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; grp.add(ring); }
    R.scene.add(grp); this.ghost = grp;
  }
  clearGhost() { if (this.ghost) { this.R.scene.remove(this.ghost); this.ghost = null; } }
  dragEnd(x, y) {
    const d = this.drag; if (!d) return; this.dragMove(x, y);
    if (!d.cell) { this.cancelDrag(); return; }
    const g = this.game;
    if (d.kind === 'tower') {
      if (!d.res.ok) { g.ev('deny', { why: d.res.why }); this.cancelDrag(); return; }
      if (d.key === 'interceptor') { this.facing = { x: d.cell.x, y: d.cell.y, dir: 0 }; $('#dragghost').classList.add('hidden'); this.drag = null; this.placing = false; this.facingMove(x, y); return; }
      g.place(d.key, d.cell.x, d.cell.y);
    } else { const r = g.useItem(d.key, d.cell.x, d.cell.y); }
    this.cancelDrag();
  }
  facingMove(x, y) {
    const f = this.facing; const p = this.R.pick(x, y); if (!p) return;
    const ang = Math.atan2(p.fy - f.y, p.fx - f.x); const dir = ((Math.round(ang / (Math.PI / 2)) % 4) + 4) % 4; if (dir === f.dir && this.ghost) return; f.dir = dir;
    this.clearGhost(); const R = this.R; const grp = new THREE.Group(); grp.position.copy(R.wp(f.x, f.y, R.cellTop(f.x, f.y)));
    const m = buildTower({ type: 'interceptor', level: 1, facing: dir }); m.userData.parts.head.rotation.y = -dir * Math.PI / 2; m.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.6; } }); grp.add(m);
    const def = TOWERS.interceptor; const sec = new THREE.Mesh(new THREE.CircleGeometry(def.range, 40, -def.cone * Math.PI / 180, def.cone * 2 * Math.PI / 180), new THREE.MeshBasicMaterial({ color: 0x8ef0ff, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide })); sec.rotation.x = -Math.PI / 2; sec.rotation.z = -dir * Math.PI / 2; sec.position.y = -R.cellTop(f.x, f.y) + 0.1; grp.add(sec);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.4, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); arrow.rotation.z = -Math.PI / 2; const ad = new THREE.Group(); arrow.position.x = 0.75; ad.add(arrow); ad.rotation.y = -dir * Math.PI / 2; ad.position.y = 0.3; grp.add(ad);
    R.scene.add(grp); this.ghost = grp;
    this.hint(`朝向：${['东', '南', '西', '北'][dir]} · 左键确认部署，右键 / Esc 取消`);
  }
  confirmFacing() { const f = this.facing; if (!f) return; if (f.tower) { if (f.dir >= 0) this.game.reorient(f.tower, f.dir); } else this.game.place('interceptor', f.x, f.y, f.dir); this.cancelDrag(); this.selKey = ''; }
  cancelDrag() { this.drag = null; this.placing = false; this.facing = null; this.clearGhost(); $('#dragghost').classList.add('hidden'); if (this.R.previewGroup) this.R.setPreview(null); this.hint(''); document.querySelectorAll('.card').forEach(c => c.classList.remove('active')); }
  hint(h) { const e = $('#hint'); e.innerHTML = h; e.classList.toggle('hidden', !h); }
  // ---- 选中 ----
  clickMap(x, y) {
    const g = this.game; if (!g) return; const p = this.R.pick(x, y); if (!p) { this.select(null); return; }
    // 优先敌人（屏幕距离）
    let best = null, bd = 30;
    for (const e of g.enemies) { if (!e.alive) continue; const [sx, sy] = this.R.project(e.x, e.y, e.flying ? 1.7 : 0.4); const d = Math.hypot(sx - x, sy - y); if (d < bd) { bd = d; best = e; } }
    if (best) { this.select({ kind: 'enemy', id: best.id }); return; }
    const t = g.towers.find(t => t.x === p.x && t.y === p.y);
    if (t) { this.select({ kind: 'tower', id: t.id }); return; }
    this.select({ kind: 'cell', x: p.x, y: p.y });
  }
  select(s) { this.sel = s; this.audio.play('click'); this.selKey = ''; this.panel(); this.selRing(); }
  selRing() {
    if (this.selMesh) { this.R.scene.remove(this.selMesh); this.selMesh = null; }
    const s = this.sel, g = this.game; if (!s || !g) return; let x, y, r = 0.6;
    if (s.kind === 'tower') { const t = g.towers.find(t => t.id === s.id); if (!t) return; x = t.x; y = t.y; const d = TOWERS[t.type]; r = d.range ? d.range + (t.type === 'sandbox' && t.level > 1 ? 0.5 : 0) + (t.type === 'interceptor' && t.level > 1 ? 0.4 : 0) : t.type === 'honeypot' ? (t.branch === 'A' ? 3.6 : d.lure) : 0.6; }
    else if (s.kind === 'cell') { x = s.x; y = s.y; r = 0.55; } else return;
    const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.05, r, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.copy(this.R.wp(x, y, this.R.cellTop(x, y) + 0.06)); this.R.scene.add(m); this.selMesh = m;
  }
  panel() {
    const s = this.sel, g = this.game, P = $('#panel'); if (!s || !g) { P.classList.add('hidden'); return; }
    let html = '', key = '';
    if (s.kind === 'tower') {
      const t = g.towers.find(t => t.id === s.id); if (!t) { this.sel = null; P.classList.add('hidden'); this.selRing(); return; }
      const d = TOWERS[t.type]; const br = t.branch && d.branches ? d.branches[t.branch] : null;
      key = [t.id, t.level, t.branch, Math.ceil(t.hp), Math.ceil(t.shield), t.enc > 0, Math.ceil(t.skillCd), Math.floor(g.compute / 5), g.intel, t.facing, t.recal > 0 ? Math.ceil(t.recal * 10) : 0].join();
      if (key === this.selKey) return;
      const st = []; if (t.enc > 0) st.push(`<span class="st enc">加密 ${t.enc.toFixed(1)}s</span>`); if (t.shield > 0) st.push(`<span class="st sh">护盾 ${Math.ceil(t.shield)}</span>`); if (t.onNode) st.push('<span class="st node">隔离节点中</span>'); const bl = g.blockLoad(t); if (g.cap(t)) st.push(`<span class="st">阻挡 ${bl}/${g.cap(t)}</span>`);
      const stats = [];
      if (t.type === 'firewall') stats.push(['还击', `${t.level > 1 ? d.up.dmg : d.dmg} / ${d.rate}s${t.level > 1 ? '（全体）' : ''}`], ['阻挡容量', g.cap(t)]);
      if (t.type === 'honeypot') stats.push(['诱敌半径', t.branch === 'A' ? 3.6 : d.lure], ['阻挡容量', g.cap(t)], ['加密', '免疫']);
      if (t.type === 'gate') stats.push(['减伤', t.level > 1 ? '30%' : '无'], ['自愈', t.level > 1 ? '14/s' : '无'], ['攻击', '不攻击']);
      if (t.type === 'interceptor') stats.push(['朝向', ['东', '南', '西', '北'][t.facing]], ['射程', (d.range + (t.level > 1 ? 0.4 : 0)).toFixed(1)], ['伤害', t.branch === 'A' ? '34 贯穿' : t.level > 1 ? '30 ×2 目标 减速' : d.dmg]);
      if (t.type === 'sandbox') stats.push(['射程', t.level > 1 ? d.up.range : d.range], ['检测', t.level > 1 ? d.up.detect : d.detect], ['范围伤害', t.level > 1 ? d.up.dmg : d.dmg]);
      if (t.type === 'repair') stats.push(['治疗', `${t.level > 1 ? d.up.heal : d.heal}/s × ${t.level > 1 ? 2 : 1}`], ['范围', d.range]);
      html = `<div class="ph" style="--c:${d.color}"><div class="pic">${icon(t.type)}</div><div><div class="pn">${d.name} <span class="lv">Lv.${t.level}</span></div><div class="pr">${d.role}${br ? ' · ' + br.name : ''}</div></div></div>
        <div class="hp"><div class="hpf" style="width:${t.hp / t.maxHp * 100}%"></div><span>${Math.ceil(t.hp)} / ${t.maxHp}</span></div>
        <div class="sts">${st.join('')}</div>
        <div class="kv">${stats.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>
        <div class="pd">${br ? br.desc : t.level > 1 && d.up2 ? d.up2 : d.desc}</div>`;
      const ui = g.upgradeInfo(t);
      if (ui && ui.branches) html += `<div class="pbt">升级分支（二选一）</div>` + ui.branches.map(b => `<button class="pbtn br" data-act="up" data-b="${b.key}" ${g.compute < b.cost || g.intel < b.intel ? 'disabled' : ''}><b>${b.name}</b><span>${icon('compute')}${b.cost} ${icon('intel')}${b.intel}</span><small>${b.desc}</small></button>`).join('');
      else if (ui) html += `<button class="pbtn" data-act="up" ${g.compute < ui.cost ? 'disabled' : ''}>${icon('up')}<b>升级到 2 级</b><span>${icon('compute')}${ui.cost}</span><small>${ui.desc}</small></button>`;
      if (t.type === 'interceptor') html += `<button class="pbtn" data-act="face" ${t.enc > 0 ? 'disabled' : ''}>${icon('view')}<b>调整朝向</b><span>${t.recal > 0 ? '校准中 ' + t.recal.toFixed(1) + 's' : '免费'}</span><small>重新校准 1.5 秒，期间不能射击</small></button>`;
      if (d.skill) html += `<button class="pbtn sk" data-act="skill" ${t.skillCd > 0 || t.enc > 0 ? 'disabled' : ''}>${icon('skill')}<b>${d.skill.name}</b><span>${t.skillCd > 0 ? '冷却 ' + Math.ceil(t.skillCd) + 's' : t.enc > 0 ? '被加密' : '就绪'}</span><small>${d.skill.desc}</small></button>`;
      html += `<button class="pbtn sell" data-act="sell">${icon('sell')}<b>撤下</b><span>返还 ${Math.round(t.spent * 0.6)} 算力</span>${t.onNode ? '<small>撤下后节点旁路直通，6 秒内不能再次隔离</small>' : ''}</button>`;
    } else if (s.kind === 'enemy') {
      const e = g.enemies.find(e => e.id === s.id && e.alive); if (!e) { this.sel = null; P.classList.add('hidden'); return; }
      const d = e.boss ? BOSSES[e.type] : ENEMIES[e.type]; key = [e.id, Math.ceil(e.hp), Math.ceil(e.shield), e.disguised, e.phase, !!e.blockedBy].join(); if (key === this.selKey) return;
      const st = []; if (e.disguised && e.revealT <= 0) st.push('<span class="st">伪装中</span>'); if (e.latent && e.revealT <= 0) st.push('<span class="st">潜伏</span>'); if (e.shield > 0) st.push(`<span class="st sh">护盾 ${Math.ceil(e.shield)}</span>`); if (e.blockedBy) st.push('<span class="st">被阻挡</span>'); if (e.trapT > 0) st.push('<span class="st">被诱捕</span>'); if (e.slowT > 0) st.push('<span class="st">减速</span>'); if (e.markT > 0) st.push('<span class="st enc">被标记</span>'); if (e.flying) st.push('<span class="st">飞行</span>');
      html = `<div class="ph" style="--c:${d.color}"><div class="pic">${icon(e.type)}</div><div><div class="pn">${d.name}${e.boss ? ' <span class="lv boss">BOSS</span>' : ''}</div><div class="pr">${e.boss ? d.title + ' · 阶段 ' + (e.phase + 1) : '来自入口 ' + e.entry}</div></div></div>
        <div class="hp"><div class="hpf red" style="width:${e.hp / e.maxHp * 100}%"></div><span>${Math.ceil(e.hp)} / ${e.maxHp}</span></div><div class="sts">${st.join('')}</div><div class="pd">${d.desc}</div>`;
    } else {
      const ct = g.cellType(s.x, s.y); key = 'c' + s.x + ',' + s.y + (g.nodes.find(n => n.x === s.x && n.y === s.y) || {}).reiso; if (key === this.selKey) return;
      const tn = { [T.LINK]: 0, [T.OLD]: 1, [T.NODE]: 2, [T.PLAT]: 3, [T.OBST]: 4, [T.STREAM]: 4, [T.GAP]: 4, [T.VOID]: 4, [T.ENTRY]: 5, [T.EXIT]: 5 }[ct];
      const info = TERRAIN[tn]; let extra = '';
      const n = g.nodes.find(n => n.x === s.x && n.y === s.y);
      if (n) extra = `<div class="kv"><div><span>节点</span><b>${n.name}</b></div><div><span>状态</span><b>${n.struct ? '已隔离（设备）' : n.iso ? `隔离器 ${Math.ceil(n.iso.t)}s · ${Math.ceil(n.iso.hp)} 耐久` : n.reiso > 0 ? `再次隔离间隔 ${n.reiso.toFixed(1)}s` : '直通'}</b></div></div>`;
      const dg = g.downgrades.some(d => d.cells.includes(g.map.idx(s.x, s.y)));
      const nm = ct === T.STREAM ? '公网流' : ct === T.GAP ? '物理气隙' : ct === T.OBST ? '数据设施' : info.name;
      html = `<div class="ph"><div><div class="pn">${nm}</div><div class="pr">坐标 (${s.x}, ${s.y})${dg ? ' · 协议降级中' : ''}</div></div></div>${extra}<div class="pd">${info.desc}</div>`;
    }
    this.selKey = key; P.innerHTML = html; P.classList.remove('hidden');
    P.querySelectorAll('[data-act]').forEach(b => b.onclick = () => this.act(b.dataset.act, b.dataset.b));
  }
  act(a, b) {
    const g = this.game, s = this.sel; const t = g.towers.find(t => t.id === s.id); if (!t) return;
    if (a === 'face') { this.facing = { x: t.x, y: t.y, dir: -1, tower: t }; this.facingMove(this.mouse.x, this.mouse.y); this.hint('移动鼠标选择新朝向，左键确认，右键 / Esc 取消'); return; }
    if (a === 'up') g.upgrade(t, b); if (a === 'skill') g.skill(t); if (a === 'sell') { g.sell(t); this.select(null); }
    this.selKey = ''; this.panel(); this.selRing();
  }
  // ================= 菜单 =================
  closeOverlays() { $('#overlay').classList.add('hidden'); $('#overlay').innerHTML = ''; if (this.game && this.wasPaused !== undefined) { this.paused = this.wasPaused; this.wasPaused = undefined; } }
  overlay(html, cls = '') { const o = $('#overlay'); o.className = 'overlay ' + cls; o.innerHTML = html; o.classList.remove('hidden'); o.querySelectorAll('button').forEach(b => b.addEventListener('pointerenter', () => this.audio.play('hover'))); return o; }
  showMenu() {
    this.stopDemo(true); this.game = null; $('#hud').classList.add('hidden'); this.closeOverlays(); this.audio.setMap(3);
    const m = $('#menu'); m.classList.remove('hidden'); this.R.labels.style.visibility = 'hidden';
    m.innerHTML = `<div class="mtitle"><div class="mlogo">${icon('core')}</div><div><div class="mt1">网络安全攻防战</div><div class="mt2">汐域守护进程 · 动态路由防御控制台 v3.6</div></div></div>
      <div class="mlog">&gt; 自治域「汐域」检测到攻击组织「蛰影」的大规模入侵。蠕虫、木马、勒索软件与僵尸网络混入正常业务流量，正涌向保存全域数据的中枢。<br>&gt; 守护进程已唤醒。请选择防区。</div>
      <div class="maps">${MAP_DEFS.map((d, i) => `<div class="mapcard" data-i="${i}" style="--c:#${d.theme.accent.toString(16).padStart(6, '0')}"><canvas width="240" height="170"></canvas><div class="mcn">${String(i + 1).padStart(2, '0')} · ${d.name}</div><div class="mcs">${d.sub}</div><div class="mcd">${d.desc}</div><div class="mce">入口：${d.entries.map(e => e.key + ' ' + e.name).join(' / ')}<br>中枢：${d.exits.map(e => e.name).join(' / ')}</div><button class="mbtn">进入防区</button></div>`).join('')}</div>
      <div class="mrow"><div class="mdemo"><div class="mdt">实战演示</div>${DEMOS.map((d, i) => `<button class="dbtn" data-d="${i}"><b>${i + 1}. ${d.name}</b><span>${d.sub}</span></button>`).join('')}</div>
      <div class="mside"><button class="sbtn" id="m-book">${icon('book')} 图鉴：设备手册 / 威胁档案</button><button class="sbtn" id="m-set">${icon('sound')} 声音设置</button><div class="mhelp">中键拖动：环绕 · Shift+中键：平移 · 滚轮：缩放 · 左键：点选与拖放部署<br>空格：暂停 · 1/2/3：速度 · H：默认视角 · N：呼叫下一波 · Esc：菜单</div></div></div>`;
    m.querySelectorAll('.mapcard').forEach(c => { this.drawMini(c.querySelector('canvas'), +c.dataset.i); c.querySelector('button').onclick = () => { this.audio.start(); this.audio.play('click'); this.startMap(+c.dataset.i); }; c.addEventListener('pointerenter', () => this.audio.play('hover')); });
    m.querySelectorAll('.dbtn').forEach(b => b.onclick = () => { this.audio.start(); this.runDemo(+b.dataset.d); });
    $('#m-book').onclick = () => this.showBook(); $('#m-set').onclick = () => this.showSettings();
  }
  drawMini(cv, mi) {
    const m = buildMap(MAP_DEFS[mi]); const g = cv.getContext('2d'); const s = Math.min(cv.width / m.w, cv.height / m.h); const ox = (cv.width - s * m.w) / 2, oy = (cv.height - s * m.h) / 2;
    const acc = '#' + MAP_DEFS[mi].theme.accent.toString(16).padStart(6, '0');
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) { const t = m.cells[m.idx(x, y)]; const c = { [T.LINK]: acc, [T.OLD]: '#d08a30', [T.NODE]: '#40ffb0', [T.PLAT]: 'rgba(255,255,255,0.12)', [T.OBST]: 'rgba(255,255,255,0.3)', [T.ENTRY]: '#ffffff', [T.EXIT]: '#ff5070', [T.STREAM]: 'rgba(180,140,255,0.35)', [T.GAP]: 'rgba(255,90,20,0.35)' }[t]; if (!c) continue; g.fillStyle = c; g.globalAlpha = t === T.LINK ? 0.8 : 1; g.fillRect(ox + x * s + 0.5, oy + y * s + 0.5, s - 1, s - 1); }
    g.globalAlpha = 1; g.font = 'bold 11px sans-serif'; g.fillStyle = '#fff'; for (const e of [...m.entries, ...m.exits]) g.fillText(e.key, ox + e.x * s + 1, oy + e.y * s + s - 2);
  }
  showPauseMenu() {
    if (!this.game) return; if (this.wasPaused === undefined) this.wasPaused = this.paused; this.paused = true;
    const o = this.overlay(`<div class="dlg small"><div class="dlgt">系统菜单</div><button class="mbtn" id="p-resume">继续</button><button class="mbtn" id="p-restart">重开本图</button><button class="mbtn" id="p-book">图鉴</button><button class="mbtn" id="p-set">声音设置</button><button class="mbtn ghost" id="p-menu">返回关卡选择</button></div>`);
    $('#p-resume').onclick = () => this.closeOverlays(); $('#p-restart').onclick = () => { this.wasPaused = undefined; this.restart(); }; $('#p-menu').onclick = () => { this.wasPaused = undefined; this.showMenu(); }; $('#p-book').onclick = () => this.showBook(); $('#p-set').onclick = () => this.showSettings();
  }
  showSettings() {
    const v = this.audio.vol; if (this.game && this.wasPaused === undefined) { this.wasPaused = this.paused; this.paused = true; }
    this.overlay(`<div class="dlg small"><div class="dlgt">声音设置</div>${[['master', '总音量'], ['music', '环境与音乐'], ['sfx', '音效']].map(([k, n]) => `<label class="sl"><span>${n}</span><input type="range" min="0" max="1" step="0.05" value="${v[k]}" data-k="${k}"></label>`).join('')}<label class="sl"><span>静音</span><input type="checkbox" id="s-mute" ${this.audio.muted ? 'checked' : ''}></label><button class="mbtn" id="s-ok">完成</button></div>`);
    document.querySelectorAll('.sl input[type=range]').forEach(i => i.oninput = () => { this.audio.setVol(i.dataset.k, +i.value); this.audio.play('click'); });
    $('#s-mute').onchange = () => { this.audio.toggleMute(); $('#btn-sound').innerHTML = icon(this.audio.muted ? 'mute' : 'sound'); };
    $('#s-ok').onclick = () => this.closeOverlays();
  }
  showBook(tab = 'dev') {
    const T3 = (kind, k, fb) => { const u = thumb(kind, k); return u ? `<img class="thumb" src="${u}">` : fb; };
    if (this.game && this.wasPaused === undefined) { this.wasPaused = this.paused; this.paused = true; }
    const tabs = [['dev', '设备手册'], ['threat', '威胁档案'], ['item', '道具'], ['status', '状态与地形'], ['map', '防区']];
    let body = '';
    if (tab === 'dev') body = TOWER_ORDER.map(k => { const d = TOWERS[k]; return `<div class="bk" style="--c:${d.color}"><div class="bki big">${T3('tower', k, icon(k))}</div><div class="bkb"><div class="bkn">${d.name}<span>${d.role} · ${{ link: '链路', node: '节点', plat: '平台' }[d.place[0]]}${d.place[1] ? ' / 节点' : ''} · ${d.cost} 算力${d.nodeIntel ? '（节点 +1 情报）' : ''} · 耐久 ${d.hp}</span></div><div class="bkd">${d.desc}</div>${d.up2 ? `<div class="bku">${thumb('tower', k, { level: 2 }) ? `<img class="bth" src="${thumb('tower', k, { level: 2 })}">` : ''}<b>升级</b> ${d.up2}（${d.up.cost} 算力）</div>` : ''}${d.branches ? Object.entries(d.branches).map(([bk, b]) => `<div class="bku">${thumb('tower', k, { level: 2, branch: bk }) ? `<img class="bth" src="${thumb('tower', k, { level: 2, branch: bk })}">` : ''}<b>分支 · ${b.name}</b>（${b.cost} 算力 + ${b.intel} 情报）${b.desc}</div>`).join('') : ''}${d.skill ? `<div class="bku sk"><b>主动技能 · ${d.skill.name}</b>（冷却 ${d.skill.cd}s）${d.skill.desc}</div>` : ''}</div></div>`; }).join('');
    if (tab === 'threat') body = Object.entries(ENEMIES).map(([k, d]) => `<div class="bk" style="--c:${d.color}"><div class="bki big">${T3('enemy', k, icon(k))}</div><div class="bkb"><div class="bkn">${d.name}<span>生命 ${d.hp} · 速度 ${d.speed}${d.flying ? ' · 飞行' : ` · 占阻挡 ${d.block}`}${d.melee ? ` · 近战 ${d.melee}` : ''}${d.ranged ? ` · 远程 ${d.ranged}` : ''}${d.node ? ` · 节点冲击 ${d.node}` : ''}</span></div><div class="bkd">${d.desc}</div></div></div>`).join('') + Object.entries(BOSSES).map(([k, d]) => `<div class="bk boss" style="--c:${d.color}"><div class="bki big">${T3('enemy', k, icon(k))}</div><div class="bkb"><div class="bkn">${d.name} · ${d.title}<span>BOSS · ${MAP_DEFS[d.map].name} 第 ${MAP_DEFS[d.map].waves} 波 · 生命 ${d.hp}</span></div><div class="bkd">${d.desc}</div></div></div>`).join('');
    if (tab === 'item') body = ITEM_ORDER.map(k => { const d = ITEMS[k]; return `<div class="bk" style="--c:#ffb050"><div class="bki">${icon(k)}</div><div class="bkb"><div class="bkn">${d.name}<span>${d.cost} ${d.res === 'intel' ? '情报' : '算力'} · 冷却 ${d.cd}s</span></div><div class="bkd">${d.desc}</div></div></div>`; }).join('') + `<div class="bk"><div class="bkb"><div class="bkn">资源</div><div class="bkd"><b>算力</b>随时间增长（交战中更快）、消灭敌人回收，用于部署、升级和备份还原；撤下返还 60%，被摧毁不退款。<br><b>情报</b>来自每波结束、消灭洪泛团 / 勒索者 / 加壳器 / Boss，以及在交战中持续守住设备隔离的节点（每 14 秒 1 点）；用于隔离节点、选择升级分支和情报道具。两种资源不能互换。</div></div></div>`;
    if (tab === 'status') body = STATUS.map(s => `<div class="bk"><div class="bkb"><div class="bkn">状态 · ${s.name}</div><div class="bkd">${s.desc}</div></div></div>`).join('') + TERRAIN.map(s => `<div class="bk"><div class="bkb"><div class="bkn">地形 · ${s.name}</div><div class="bkd">${s.desc}</div></div></div>`).join('') + `<div class="bk"><div class="bkb"><div class="bkn">路由规则</div><div class="bkd">各入口沿通行代价最低的路线前往最近的中枢；通行或速度变化时所有路线同步更新，场上敌人从当前位置掉头或转向，不会瞬移。任何会让入口或场上地面敌人无路可走的操作都会被拒绝（红色标出被封死的位置），也不消耗资源；Boss 只会选择不会封死道路的位置。节点恢复直通后有 6 秒再次隔离间隔。</div></div></div>`;
    if (tab === 'map') body = MAP_DEFS.map((d, i) => `<div class="bk" style="--c:#${d.theme.accent.toString(16).padStart(6, '0')}"><div class="bkb"><div class="bkn">${d.name}<span>${d.sub}</span></div><div class="bkd">${d.desc}<br>交换节点：${d.nodes.map(n => n.name).join('、')}</div></div></div>`).join('');
    const o = this.overlay(`<div class="dlg book"><div class="dlgt">图鉴</div><div class="tabs">${tabs.map(([k, n]) => `<button class="tab ${k === tab ? 'on' : ''}" data-t="${k}">${n}</button>`).join('')}</div><div class="bkl">${body}</div><button class="mbtn" id="b-close">关闭</button></div>`);
    o.querySelectorAll('.tab').forEach(b => b.onclick = () => { this.audio.play('click'); this.showBook(b.dataset.t); }); $('#b-close').onclick = () => this.closeOverlays();
  }
  showReport(win) {
    const g = this.game; if (!g || this.demo) return; const s = g.stats; this.paused = true;
    this.overlay(`<div class="dlg report ${win ? 'win' : 'lose'}"><div class="rhead"><div class="rst">${win ? 'INCIDENT CLOSED · 已处置' : 'INCIDENT · 中枢失守'}</div><div class="rt">事件报告 · ${MAP_DEFS[g.mi].name}</div><div class="rsub">${win ? `守护进程顶住了全部 ${g.waves.length} 波入侵。` : `中枢完整度归零，防线在第 ${g.wave + 1} 波失守。`}</div></div>
      <div class="rgrid">${[['作战时长', fmtT(g.t)], ['坚持波次', `${Math.max(0, g.wave + (win ? 1 : 0))} / ${g.waves.length}`], ['中枢完整度', Math.ceil(g.integrity) + '%'], ['清除威胁', s.kills], ['突破中枢', s.leaks], ['部署设备', s.built], ['设备损毁', s.lost], ['路由收敛', s.reroutes + ' 次'], ['守住隔离得情报', s.isoHeld], ['道具 / 技能', `${s.items} / ${s.skills}`], ['设备承伤', Math.round(s.dmgTaken)], ['累计算力', Math.round(s.computeGot)]].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>
      <div class="rbtns"><button class="mbtn" id="r-again">重开本图</button><button class="mbtn ghost" id="r-menu">返回关卡选择</button></div></div>`, 'report');
    $('#r-again').onclick = () => this.restart(); $('#r-menu').onclick = () => this.showMenu();
  }
  // ================= 演示 =================
  runDemo(i) {
    this.wipe('实战演示 · ' + DEMOS[i].name); this.closeOverlays(); $('#menu').classList.add('hidden'); this.R.labels.style.visibility = ''; this.demo = new DemoRunner(this, DEMOS[i]); this.demo.start(); $('#demobar').classList.remove('hidden');
    $('#demobar').innerHTML = `<span class="dtag">实战演示 ${i + 1}/3 · ${DEMOS[i].name}</span><button id="demo-exit">退出演示（Esc）</button>`; $('#demo-exit').onclick = () => this.stopDemo();
  }
  stopDemo(silent) { if (!this.demo) return; this.demo.stop(); this.demo = null; $('#demobar').classList.add('hidden'); $('#subtitle').classList.add('hidden'); $('#cursor').classList.add('hidden'); this.cancelDrag(); if (!silent) this.showMenu(); }
  // ================= 主循环 =================
  loop(now) {
    requestAnimationFrame(t => this.loop(t));
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    if (this.exporting) return;
    if (this.demo) { this.demo.advance(dt); this.frame(dt); return; }
    if (this.game) {
      if (!this.paused && $('#overlay').classList.contains('hidden')) { this.acc = (this.acc || 0) + dt * this.speed; let n = 0; while (this.acc >= DT && n < 12) { this.game.step(); this.acc -= DT; n++; } }
      this.frame(this.paused ? 0 : dt * this.speed, dt);
    } else this.idleMenu(dt);
  }
  uiPad() { const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 14; const hud = !$('#hud').classList.contains('hidden'); this.R.setPad(hud ? rem * 4.4 : 0, hud ? rem * 11 : 0); }
  frame(gdt, rdt) {
    if (!this.game) return; this.uiPad(); this.handleEvents(); try { this.R.sync(this.game, rdt !== undefined ? rdt : gdt, this); } catch (err) { console.warn('sync', err); } this.updateHud(); this.R.render();
  }
  idleMenu(dt) {
    this.R.setPad(0, 0);
    if (!this.menuGame) { this.menuGame = new Game(0); this.R.loadMap(this.menuGame); this.menuGame.noAutoWave = true; }
    this.R.cam.yaw += dt * 0.05; try { this.R.sync(this.menuGame, dt, this); } catch (err) { console.warn('sync', err); } this.R.render();
  }
}

const app = window.app = new App();
// ================= 视频导出接口 =================
window.videoExport = {
  runs: ['demo-1', 'demo-2', 'demo-3'],
  async begin(runId, opts = {}) {
    const i = this.runs.indexOf(runId); if (i < 0) throw new Error('unknown run ' + runId);
    const fps = opts.fps || 30; app.exporting = true; app.stopDemo(true); app.closeOverlays();
    $('#menu').classList.add('hidden'); app.runDemo(i); app.demo.exportMode = true; app.R.resize();
    this.fps = fps; this.cur = 0; this.lastT = 0;
    return { frames: Math.ceil(app.demo.def.duration * fps) };
  },
  async frame(i) {
    const t = i / this.fps; const d = app.demo; if (!d) return;
    const dt = Math.max(0, t - this.lastT); this.lastT = t;
    d.advanceTo(t); app.handleEvents(); try { app.R.sync(app.game, dt, app); } catch (err) { console.warn('sync', err); } app.updateHud(true); app.R.render();
    await new Promise(r => { let done = false; requestAnimationFrame(() => { if (!done) { done = true; r(); } }); setTimeout(() => { if (!done) { done = true; r(); } }, 60); });
  },
  end() { app.exporting = false; app.stopDemo(true); app.showMenu(); },
};
