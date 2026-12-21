// ============ 界面 (HUD / 面板 / 屏幕) ============
import { MAPS, TOWERS, TOWER_ORDER, TOWER_GROUPS, ENEMIES, BOSSES, ITEMS, ITEM_ORDER, WAVES, ECON, DOCS } from './data.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };

export class UI {
  constructor(game) {
    this.game = game;
    this.sel = null; // 选中对象 {kind:'tower'|'enemy'|'cell', ref}
    this.buildLevelCards();
    this.buildDemoCards();
    this.buildDeployBar();
    this.buildItemCards();
    this.bindStatic();
    this._last = {};
  }

  // ---------- 静态绑定 ----------
  bindStatic() {
    const g = this.game;
    $('btn-levels').onclick = () => { g.audio.ui(); this.show('screen-levels'); };
    $('btn-demos').onclick = () => { g.audio.ui(); this.show('screen-demos'); };
    $('btn-help').onclick = () => { g.audio.ui(); this.showDoc('help'); };
    $('btn-ency').onclick = () => { g.audio.ui(); this.showDoc('devices'); };
    $('btn-settings').onclick = () => { g.audio.ui(); this.show('screen-settings'); };
    document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { g.audio.ui(); this.show(g.fromGame ? 'screen-game' : 'screen-menu'); });
    $('btn-speed').onclick = () => g.toggleSpeed();
    $('btn-pause').onclick = () => g.togglePause();
    $('btn-view').onclick = () => g.resetView();
    $('btn-menu').onclick = () => { g.audio.ui(); $('modal-menu').classList.remove('hidden'); };
    $('btn-resume').onclick = () => { g.audio.ui(); $('modal-menu').classList.add('hidden'); };
    $('btn-restart').onclick = () => { g.audio.ui(); $('modal-menu').classList.add('hidden'); g.restartLevel(); };
    $('btn-quit').onclick = () => { g.audio.ui(); $('modal-menu').classList.add('hidden'); g.quitToLevels(); };
    $('btn-retry').onclick = () => { g.audio.ui(); g.restartLevel(); };
    $('btn-to-levels').onclick = () => { g.audio.ui(); g.quitToLevels(); };
    $('btn-to-menu').onclick = () => { g.audio.ui(); g.quitToMenu(); };
    $('btn-demo-exit').onclick = () => g.exitDemo();
    $('set-music').oninput = (e) => g.audio.setMusicVol(e.target.value / 100);
    $('set-sfx').oninput = (e) => g.audio.setSfxVol(e.target.value / 100);
    $('set-mute').onclick = (e) => { const m = g.audio.muted = !g.audio.muted; e.target.textContent = m ? '取消静音' : '开启静音'; g.audio._applyVol(); };
    // 确认框
    $('confirm-yes').onclick = () => { $('modal-confirm').classList.add('hidden'); if (this._confirmCb) { const f = this._confirmCb; this._confirmCb = null; f(true); } };
    $('confirm-no').onclick = () => { $('modal-confirm').classList.add('hidden'); if (this._confirmCb) { const f = this._confirmCb; this._confirmCb = null; f(false); } };
  }
  confirm(title, text, cb) {
    $('confirm-title').textContent = title;
    $('confirm-text').innerHTML = text;
    $('modal-confirm').classList.remove('hidden');
    this._confirmCb = cb;
  }

  show(id) {
    for (const s of ['screen-menu', 'screen-levels', 'screen-demos', 'screen-doc', 'screen-settings', 'screen-settle'])
      $(s).classList.toggle('hidden', s !== id);
    $('screen-game').classList.toggle('hidden', id !== null && id !== 'screen-game');
    if (id === null) $('screen-game').classList.remove('hidden');
    this.fromGame = id === 'screen-game';
  }

  // ---------- 关卡 / 演示卡 ----------
  buildLevelCards() {
    const box = $('level-cards'); box.innerHTML = '';
    MAPS.forEach((m, i) => {
      const c = el('div', 'lvl-card');
      c.innerHTML = `<div class="lc-art" style="background:linear-gradient(135deg,${m.accent}22,#0a1420)">${m.art}</div>
        <div class="lc-name">${m.name}</div>
        <div class="lc-sub">${m.sub}</div>
        <div class="lc-desc">${m.desc}</div>
        <div class="lc-waves">${m.waves} 波 · Boss 战 included</div>`;
      c.onclick = () => { this.game.audio.ui(); this.game.startLevel(i); };
      box.appendChild(c);
    });
  }
  buildDemoCards() {
    const box = $('demo-cards'); box.innerHTML = '';
    const demos = this.game.demoList();
    demos.forEach(d => {
      const c = el('div', 'lvl-card');
      c.innerHTML = `<div class="lc-art" style="background:linear-gradient(135deg,#35e0ff22,#0a1420)">▶</div>
        <div class="lc-name">${d.name}</div>
        <div class="lc-sub">${d.sub}</div>
        <div class="lc-desc">${d.desc}</div>
        <div class="lc-waves">实时演出 · 约 ${d.dur}s</div>`;
      c.onclick = () => { this.game.audio.ui(); this.game.startDemo(d.id); };
      box.appendChild(c);
    });
  }

  // ---------- 文档 ----------
  showDoc(key) {
    this.show('screen-doc');
    const tabs = $('doc-tabs'); tabs.innerHTML = '';
    const pages = { help: '作战手册', devices: '设备手册', threats: '威胁档案', routes: '地图档案' };
    for (const k in pages) {
      const b = el('button', 'doc-tab' + (k === key ? ' active' : ''), pages[k]);
      b.onclick = () => { this.game.audio.ui(); this.showDoc(k); };
      tabs.appendChild(b);
    }
    const d = DOCS[key];
    $('doc-title').textContent = d.title;
    const body = $('doc-body');
    if (d.html) body.innerHTML = d.html;
    else {
      body.innerHTML = '<div class="doc-grid">' + d.cards.map(c =>
        `<div class="doc-card"><div class="dc-name">${c.name}</div><div class="dc-tag">${c.tag}</div><p>${c.text}</p></div>`).join('') + '</div>';
    }
  }

  // ---------- 部署栏 ----------
  buildDeployBar() {
    const box = $('deploy-groups'); box.innerHTML = '';
    for (const grp of TOWER_GROUPS) {
      const g = el('div', 'dgroup');
      g.appendChild(el('div', 'dgroup-label', grp.name));
      const cards = el('div', 'dgroup-cards');
      for (const id of grp.ids) {
        const t = TOWERS[id];
        const c = el('div', 'tcard');
        c.dataset.type = id;
        const cost = Object.entries(t.nodeOnly ? t.cost : t.cost).map(([k, v]) => `<span class="${k === 'intel' ? 'intel' : ''}">${k === 'power' ? '⚡' : '🧠'}${v}</span>`).join(' ');
        c.innerHTML = `<div class="tc-ico">${t.icon}</div><div class="tc-name">${t.name}</div><div class="tc-cost">${cost}</div>`;
        c.title = t.desc;
        cards.appendChild(c);
      }
      g.appendChild(cards);
      box.appendChild(g);
    }
  }
  refreshCards(sim) {
    document.querySelectorAll('.tcard').forEach(c => {
      const t = TOWERS[c.dataset.type];
      const cost = t.nodeOnly ? t.cost : t.cost;
      const ok = (!cost.power || sim.power >= cost.power) && (!cost.intel || sim.intel >= cost.intel);
      c.classList.toggle('cant', !ok);
    });
  }

  // ---------- 道具栏 ----------
  buildItemCards() {
    const box = $('hud-items'); box.innerHTML = '';
    for (const id of ITEM_ORDER) {
      const it = ITEMS[id];
      const c = el('div', 'item-card');
      c.dataset.item = id;
      c.title = it.desc;
      const cost = Object.entries(it.cost).map(([k, v]) => `${k === 'power' ? '⚡' : '🧠'}${v}`).join(' ');
      c.innerHTML = `<div class="it-ico">${it.icon}</div>
        <div class="it-info"><div class="it-name">${it.name}</div><div class="it-meta">${cost} · 冷却 ${it.cd}s</div></div>
        <div class="it-cd hidden"></div>`;
      box.appendChild(c);
    }
  }
  refreshItems(sim) {
    document.querySelectorAll('.item-card').forEach(c => {
      const id = c.dataset.item;
      const cd = sim.itemCd[id] || 0;
      const it = ITEMS[id];
      const ok = cd <= 0 && (!it.cost.power || sim.power >= it.cost.power) && (!it.cost.intel || sim.intel >= it.cost.intel);
      c.classList.toggle('ready', ok);
      c.classList.toggle('cd', cd > 0);
      const cde = c.querySelector('.it-cd');
      if (cd > 0) { cde.classList.remove('hidden'); cde.textContent = cd.toFixed(0) + 's'; }
      else cde.classList.add('hidden');
    });
  }

  // ---------- 顶栏 / 预报 ----------
  refreshHud(sim) {
    const set = (id, v) => { const e = $(id); const s = String(v); if (this._last[id] !== s) { e.textContent = s; this._last[id] = s; } };
    set('hud-power-val', Math.floor(sim.power));
    set('hud-intel-val', Math.floor(sim.intel));
    const cv = Math.ceil(sim.core);
    set('hud-core-val', cv);
    $('core-bar-fill').style.width = cv + '%';
    $('core-bar-fill').style.background = cv > 50 ? 'linear-gradient(90deg,#1fae62,#4dffa6)' : cv > 25 ? 'linear-gradient(90deg,#c47f17,#ffc857)' : 'linear-gradient(90deg,#a02040,#ff5470)';
    $('hud-core-val').className = cv > 50 ? '' : cv > 25 ? 'warn' : 'crit';
    const total = WAVES[sim.mapDef.id].length;
    set('hud-wave-val', sim.waveIdx < 0 ? `准备` : `${Math.min(sim.waveIdx + 1, total)}/${total}`);
    // 预报
    const fc = sim.forecast();
    const fl = $('forecast-list');
    let html = '';
    if (fc) {
      for (const ch in fc.counts) {
        const e = sim.mapDef.entrances[ch];
        const items = Object.entries(fc.counts[ch]).map(([n, c]) => `${n}×${c}`).join(' ');
        html += `<div class="fc-row"><span class="fc-dot" style="background:#${e.color.toString(16).padStart(6, '0')}"></span><span class="fc-name">${ch} ${e.name}</span><span class="fc-count">${items}</span></div>`;
      }
      if (fc.boss) html += `<div class="fc-row" style="border-color:#ff5470"><span class="fc-dot" style="background:#ff5470"></span><span class="fc-name" style="color:#ffb9c6">⚠ Boss 来袭</span></div>`;
    } else html = `<div class="fc-row"><span class="fc-name" style="color:var(--c-dim)">全部波次已结束</span></div>`;
    if (this._last.fc !== html) { fl.innerHTML = html; this._last.fc = html; }
  }

  // ---------- 选中面板 ----------
  showSelect(kind, ref) {
    this.sel = { kind, ref };
    this.refreshSelect();
  }
  hideSelect() { this.sel = null; $('hud-select').classList.add('hidden'); }
  refreshSelect() {
    const p = $('hud-select');
    if (!this.sel) { p.classList.add('hidden'); return; }
    const g = this.game, sim = g.sim;
    const { kind, ref } = this.sel;
    p.classList.remove('hidden');
    let html = '';
    if (kind === 'tower') {
      const t = ref, d = t.def;
      const hpPct = Math.max(0, t.hp / t.maxHp * 100);
      let acts = '';
      const upCost = d.upCost ? Object.entries(d.upCost).map(([k, v]) => `${k === 'power' ? '⚡' : '🧠'}${v}`).join(' ') : '';
      if (t.level < 2) {
        if (d.branches && !t.branch) {
          acts += `<div class="branch-row">` + d.branches.map((b, i) =>
            `<button class="branch-btn" data-branch="${i}">${b.name}<br><span style="font-size:11px;color:var(--c-dim)">${b.desc}</span></button>`).join('') + `</div>`;
          acts += `<button class="sel-btn" data-act="branchHint" disabled>先选分支(🧠8)再升级</button>`;
        } else {
          acts += `<button class="sel-btn" data-act="upgrade" ${sim.power < (d.upCost.power || 0) || sim.intel < (d.upCost.intel || 0) ? 'disabled' : ''}>升级 Lv2 (${upCost})</button>`;
        }
      } else acts += `<div style="color:var(--c-green);font-size:12px">已满级${t.branch ? ' · 分支 ' + d.branches.find(b => b.id === t.branch).name : ''}</div>`;
      if (d.skill) acts += `<button class="sel-btn" data-act="skill" ${t.skillCd > 0 || t.encrypt > 0 ? 'disabled' : ''}>${d.skill.name}${t.skillCd > 0 ? ` (${t.skillCd.toFixed(0)}s)` : ''}</button>`;
      acts += `<button class="sel-btn danger" data-act="sell">撤下 (退还部分算力)</button>`;
      html = `<h4>${d.icon} ${d.name} ${t.level >= 2 ? '<span style="color:var(--c-amber)">Lv2</span>' : 'Lv1'}${t.onNode ? ' · <span style="color:var(--c-red)">隔离节点中</span>' : ''}</h4>
        <div class="sel-sub">${d.cls} · ${t.encrypt > 0 ? `<span style="color:var(--c-purple)">被加密 ${t.encrypt.toFixed(0)}s</span>` : '状态正常'}</div>
        <div class="sel-hp"><i style="width:${hpPct}%"></i></div>
        <div class="sel-sub" style="margin-bottom:6px">${Math.ceil(t.hp)} / ${t.maxHp}</div>
        <div class="sel-actions">${acts}</div>`;
    } else if (kind === 'enemy') {
      const e = ref, d = e.def;
      html = `<h4>${d.icon} ${d.name}${e.boss ? ' · <span style="color:var(--c-red)">BOSS</span>' : ''}</h4>
        <div class="sel-sub">入口 ${e.entrance} · 速度 ${d.speed} ·${e.flying ? ' 飞行(无线层)' : ''}${e.revealed ? '' : ' · <span style="color:var(--c-amber)">伪装中</span>'}${e.shield > 0 ? ` · 护盾 ${Math.ceil(e.shield)}` : ''}</div>
        <div class="sel-hp"><i style="width:${Math.max(0, e.hp / e.maxHp * 100)}%"></i></div>
        <div class="sel-sub">${d.desc}</div>`;
    } else if (kind === 'cell') {
      const c = ref;
      const names = { '.': '链路', o: '旧链路', N: '交换节点', P: '设备平台', '#': '障碍' };
      let extra = '';
      if (c.type === 'N') extra = c.isolated ? `<div style="color:var(--c-red)">已隔离${c.tempIso ? '（应急隔离器, 剩余 ' + c.tempIso.dur.toFixed(0) + 's, 耐久 ' + Math.ceil(c.tempIso.hp) + '）' : '（塔隔离）'}</div>` : (c.reCd > 0 ? `<div style="color:var(--c-amber)">旁路直通, ${c.reCd.toFixed(0)}s 内无法再次隔离</div>` : '<div style="color:var(--c-green)">直通</div>');
      if (c.downgrade > 0) extra += `<div style="color:var(--c-amber)">协议降级中 (${c.downgrade.toFixed(0)}s)</div>`;
      if (c.blackhole > 0) extra += `<div style="color:var(--c-purple)">路由黑洞 (${c.blackhole.toFixed(0)}s)</div>`;
      if (c.lock > 0) extra += `<div style="color:var(--c-red)">被锁死 (${c.lock.toFixed(0)}s)</div>`;
      html = `<h4>🗺️ ${names[c.type] || c.type} (${c.x},${c.z})</h4>${extra}<div class="sel-sub">${c.type === '.' ? '可部署防火墙 / 蜜罐' : c.type === 'o' ? '旧链路: 减速 + 木马显形, 可部署防火墙 / 蜜罐' : c.type === 'N' ? '可部署防火墙 / 网闸 / 应急隔离器以隔离节点' : c.type === 'P' ? '可部署拦截器 / 沙箱 / 修复进程' : '不能通行, 不能部署'}</div>`;
    }
    if (this._last.sel !== html) { p.innerHTML = html; this._last.sel = html; }
    p.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
      const act = b.dataset.act;
      if (act === 'upgrade') g.upgradeSelected();
      if (act === 'skill') g.useSkillSelected();
      if (act === 'sell') g.sellSelected();
    });
    p.querySelectorAll('[data-branch]').forEach(b => b.onclick = () => g.chooseBranchSelected(parseInt(b.dataset.branch)));
  }

  // ---------- toast / 字幕 ----------
  toast(msg, cls = '') {
    const box = $('hud-toast');
    const t = el('div', 'toast ' + cls, msg);
    box.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3100);
    while (box.children.length > 5) box.firstChild.remove();
  }
  subtitle(text) {
    const s = $('hud-subtitle');
    if (!text) { s.classList.add('hidden'); return; }
    s.textContent = text;
    s.classList.remove('hidden');
  }
  demoBar(title) {
    const b = $('demo-bar');
    if (!title) { b.classList.add('hidden'); return; }
    $('demo-bar-title').textContent = title;
    b.classList.remove('hidden');
  }

  // ---------- 结算 ----------
  showSettle(sim, won) {
    this.show('screen-settle');
    $('settle-title').textContent = won ? '事件报告 · 防线守住' : '事件报告 · 中枢沦陷';
    const s = sim.stats;
    $('settle-body').innerHTML = `
      <div class="settle-result ${won ? 'win' : 'lose'}">${won ? '✓ 任务完成' : '✗ 防御失败'}</div>
      <div class="settle-stats">
        <div class="stat-row"><span>到达波次</span><b>${sim.waveIdx + 1} / ${WAVES[sim.mapDef.id].length}</b></div>
        <div class="stat-row"><span>消灭威胁</span><b>${s.kills}</b></div>
        <div class="stat-row"><span>突破中枢</span><b>${s.leaked}</b></div>
        <div class="stat-row"><span>中枢完整度</span><b>${Math.ceil(sim.core)}%</b></div>
        <div class="stat-row"><span>造成伤害</span><b>${Math.floor(s.dmgDealt)}</b></div>
        <div class="stat-row"><span>部署设备 / 损失</span><b>${s.towersBuilt} / ${s.towersLost}</b></div>
        <div class="stat-row"><span>路线重收敛</span><b>${s.reroutes} 次</b></div>
        <div class="stat-row"><span>技能 / 道具</span><b>${s.skills} / ${s.items}</b></div>
      </div>`;
  }
}
