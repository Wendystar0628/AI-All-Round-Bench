// 界面模块：屏幕流转、HUD、部署栏、检视面板、图鉴、结算、提示。
import { TOWERS, ENEMIES, BOSSES, ITEMS, STATUS_HELP, TERRAIN_HELP } from './defs.js';
import { MAPS, WAVES } from './maps.js';

const S = (inner, vb = '0 0 24 24') => `<svg viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

export const ICONS = {
  firewall: S('<rect x="3" y="8" width="18" height="12" rx="1"/><path d="M3 12h18M3 16h18M8 8v4M16 8v4M12 12v4M8 16v4M16 16v4"/><path d="M6 8V5h4v3M14 8V5h4v3"/>'),
  honeypot: S('<path d="M12 2l8 4.5v9L12 20l-8-4.5v-9z"/><path d="M12 7c2 2.5 3 4 3 5.5a3 3 0 11-6 0C9 11 10 9.5 12 7z" fill="currentColor" stroke="none" opacity="0.85"/>'),
  gap: S('<rect x="4" y="4" width="4" height="16" rx="1"/><rect x="16" y="4" width="4" height="16" rx="1"/><path d="M10 7l-2 4h3l-2 4 4-5h-3l2-3z" fill="currentColor" stroke="none"/>'),
  interceptor: S('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><path d="M12 12l6-6" stroke-width="2.4"/>'),
  sandbox: S('<path d="M4 15a8 8 0 0116 0"/><path d="M2 15h20" /><path d="M9 15v-3l1.5-4h3L15 12v3"/><circle cx="12" cy="9" r="1" fill="currentColor" stroke="none"/><path d="M7 19h10" />'),
  repair: S('<circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10" stroke-width="2.6"/>'),
  isolator: S('<circle cx="12" cy="12" r="9"/><path d="M6 6l12 12" stroke-width="2.4"/>'),
  downgrade: S('<path d="M12 3v10M8 9l4 4 4-4"/><path d="M4 15c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 4 0M4 19c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 4 0"/>'),
  restore: S('<path d="M4 10a8 8 0 111 7"/><path d="M4 4v6h6"/><rect x="9" y="11" width="6" height="5" rx="1"/>'),
  worm: S('<circle cx="5" cy="15" r="2.4"/><circle cx="10" cy="13" r="2.4"/><circle cx="15" cy="14.5" r="2.4"/><circle cx="19.5" cy="11" r="2.6"/><path d="M21 9l1.5-2M21.5 12.5l2 .5"/>'),
  flood: S('<path d="M2 8c2.5-2 5-2 7.5 0s5 2 7.5 0 3.5-1.5 5 0M2 13c2.5-2 5-2 7.5 0s5 2 7.5 0 3.5-1.5 5 0M2 18c2.5-2 5-2 7.5 0s5 2 7.5 0 3.5-1.5 5 0"/>'),
  trojan: S('<rect x="4" y="8" width="16" height="12" rx="1"/><path d="M4 12h16M12 8v12"/><path d="M8 8c0-2 1.5-3 4-3s4 1 4 3"/>'),
  ransom: S('<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 118 0v3"/><circle cx="12" cy="15" r="1.6" fill="currentColor" stroke="none"/><path d="M12 16.5V18"/>'),
  fakeap: S('<rect x="3" y="14" width="18" height="6" rx="1.5"/><path d="M8 14V9M12 14V7M16 14V9"/><path d="M6 5a8 8 0 0112 0M9 8a4.5 4.5 0 016 0" opacity="0.7"/>'),
  packer: S('<path d="M12 2l8 4.5v9L12 20l-8-4.5v-9z"/><path d="M12 2v9M4 6.5l8 4.5 8-4.5M12 11v9"/>'),
  wangui: S('<path d="M4 18h16M5 18l-1-9 5 4 3-7 3 7 5-4-1 9"/><circle cx="12" cy="14" r="1.4" fill="currentColor" stroke="none"/>'),
  shenlou: S('<path d="M12 2l7 10-7 10-7-10z"/><path d="M12 2v20M5 12h14" opacity="0.6"/>'),
  zhieying: S('<path d="M12 3c-4 0-6 3-6 7v8l3-2 3 2 3-2 3 2v-8c0-4-2-7-6-7z"/><circle cx="9.5" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="14.5" cy="10" r="1.2" fill="currentColor" stroke="none"/>'),
  compute: S('<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" fill="currentColor" stroke="none"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>'),
  intel: S('<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
};

const $ = (id) => document.getElementById(id);
const fmtTime = (t) => {
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

export class UI {
  constructor(audio) {
    this.audio = audio;
    this.game = null;
    this.screen = 'title';
    this.sel = null; // {kind:'tower'|'enemy'|'cell', id/x/y}
    this.onAction = null; // (action, ...args) => void，由 main 注入
    this.onScreen = null;
    this._logCount = 0;
    this._fcTimer = 0;
    this._buildStatic();
  }

  // ---------- 静态构建 ----------
  _buildStatic() {
    $('ico-compute').innerHTML = ICONS.compute;
    $('ico-intel').innerHTML = ICONS.intel;
    $('ico-compute').style.color = 'var(--cyan)';
    $('ico-intel').style.color = 'var(--amber)';
    // 关卡卡片
    const lc = $('level-cards');
    lc.innerHTML = '';
    MAPS.forEach((m, i) => {
      const div = document.createElement('div');
      div.className = 'level-card';
      const best = this._getBest(m.id);
      div.innerHTML = `
        <div class="lc-num">OP-0${i + 1} // ${m.waves} WAVES</div>
        <h3>${m.name}</h3>
        <div class="lc-org">${m.org}</div>
        <div class="lc-desc">${m.desc}</div>
        <div class="lc-meta"><span>入口 ${Object.keys(m.entrances).length}</span><span>出口 ${Object.keys(m.exits).length}</span><span>节点 ${m.nodes.length}</span></div>
        <div class="lc-threat">末波 Boss：${Object.values(BOSSES).find(b => b.map === m.id)?.name ?? '—'}</div>
        ${best ? `<div class="lc-best">最佳：${best}</div>` : ''}`;
      div.addEventListener('click', () => { this.audio.play('click'); this.onAction?.('startMap', m.id); });
      lc.appendChild(div);
    });
    // 演示卡片
    const dc = $('demo-cards');
    dc.innerHTML = '';
    const demos = [
      { id: 'demo-1', name: '分段取舍', map: '分段内网', dur: '约 18 秒', desc: '玩家把网闸拖到西边界节点，预览中 A 折向 DMZ 互联，确认后办公网段的敌人掉头。' },
      { id: 'demo-2', name: '旁路直通', map: '骨干流域 · 洪峰', dur: '约 20 秒', desc: '洪泛团冲垮节点上的网闸，C、B 的路线改回原来的数据中心，玩家同时在 A 的路线上投下协议降级。' },
      { id: 'demo-3', name: '蛰影现身', map: '气隙深层 · 第 16 波', dur: '约 20 秒', desc: '蛰影锁死前方一段运维环，各入口的路线重新收敛，玩家选中修复进程释放冗余切换。' },
    ];
    for (const d of demos) {
      const div = document.createElement('div');
      div.className = 'demo-card';
      div.innerHTML = `<h3>${d.name}</h3><div class="dc-map">${d.map}</div><div class="dc-desc">${d.desc}</div><div class="dc-dur">时长 ${d.dur}</div>`;
      div.addEventListener('click', () => { this.audio.play('click'); this.onAction?.('startDemo', d.id); });
      dc.appendChild(div);
    }
    // 返回按钮
    document.querySelectorAll('[data-back]').forEach(b => {
      b.addEventListener('click', () => { this.audio.play('click'); this.onAction?.('back', b.dataset.back); });
    });
    // 界面悬停音效（节流）
    let lastHover = 0;
    document.addEventListener('mouseover', (e) => {
      const el = e.target.closest && e.target.closest('.btn, .card, .codex-tab, .level-card, .demo-card, .speed-btn, .icon-btn');
      if (!el) return;
      const now = performance.now();
      if (now - lastHover < 90) return;
      lastHover = now;
      this.audio.play('hover');
    });
    // 标题按钮
    $('btn-start').addEventListener('click', () => { this.audio.play('click'); this.onAction?.('screen', 'levels'); });
    $('btn-demos').addEventListener('click', () => { this.audio.play('click'); this.onAction?.('screen', 'demos'); });
    $('btn-codex').addEventListener('click', () => { this.audio.play('click'); this.onAction?.('screen', 'codex'); });
    $('btn-settings').addEventListener('click', () => { this.audio.play('click'); this.onAction?.('screen', 'settings'); });
    $('btn-help').addEventListener('click', () => { this.audio.play('click'); this.onAction?.('screen', 'help'); });
    // 设置滑块
    for (const k of ['master', 'music', 'sfx', 'ambient']) {
      const el = $(`vol-${k}`);
      el.value = this.audio.vol[k];
      $(`vol-${k}-v`).textContent = Math.round(this.audio.vol[k] * 100) + '%';
      el.addEventListener('input', () => {
        this.audio.setVol(k, parseFloat(el.value));
        $(`vol-${k}-v`).textContent = Math.round(el.value * 100) + '%';
      });
    }
    this._updateMuteBtn();
    $('btn-mute').addEventListener('click', () => {
      this.audio.setMuted(!this.audio.muted);
      this._updateMuteBtn();
      this.audio.play('click');
    });
    // 构建部署栏
    this._buildDeployBar();
    // 图鉴
    this._buildCodex();
    // 速度按钮
    document.querySelectorAll('[data-speed]').forEach(b => {
      b.addEventListener('click', () => { this.audio.play('click'); this.onAction?.('speed', parseInt(b.dataset.speed)); });
    });
    $('btn-pause').addEventListener('click', () => { this.audio.play('click'); this.onAction?.('pause'); });
    $('btn-default-view').addEventListener('click', () => { this.audio.play('click'); this.onAction?.('defaultView'); });
    $('btn-menu').addEventListener('click', () => { this.audio.play('click'); this.onAction?.('pause'); });
    $('btn-resume').addEventListener('click', () => { this.audio.play('click'); this.onAction?.('resume'); });
    $('btn-restart').addEventListener('click', () => { this.audio.play('click'); this.onAction?.('restart'); });
    $('btn-quit').addEventListener('click', () => { this.audio.play('click'); this.onAction?.('quit'); });
    $('btn-pause-settings').addEventListener('click', () => { this.audio.play('click'); this.onAction?.('screen', 'settings'); });
    $('btn-result-restart').addEventListener('click', () => { this.audio.play('click'); this.onAction?.('restart'); });
    $('btn-result-quit').addEventListener('click', () => { this.audio.play('click'); this.onAction?.('quit'); });
    $('demo-exit').addEventListener('click', () => { this.audio.play('click'); this.onAction?.('quitDemo'); });
    const callWaveBtn = $('btn-call-wave');
    if (callWaveBtn) callWaveBtn.addEventListener('click', () => { this.audio.play('click'); this.onAction?.('callWave'); });
    // 顶栏静音按钮
    const muteBtn = $('btn-mute-hud');
    if (muteBtn) {
      const render = () => {
        muteBtn.innerHTML = this.audio.muted
          ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 9l5 6M21 9l-5 6"/></svg>'
          : '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 8a5 5 0 010 8M18.5 5.5a9 9 0 010 13"/></svg>';
        muteBtn.title = this.audio.muted ? '取消静音' : '静音';
      };
      render();
      muteBtn.addEventListener('click', () => {
        this.audio.ensure();
        this.audio.setMuted(!this.audio.muted);
        render();
        this._updateMuteBtn();
        if (!this.audio.muted) this.audio.play('click');
      });
      this._renderHudMute = render;
    }
  }

  _updateMuteBtn() {
    const b = $('btn-mute');
    b.textContent = this.audio.muted ? '已静音' : '未静音';
    b.classList.toggle('danger', this.audio.muted);
    if (this._renderHudMute) this._renderHudMute();
  }

  _getBest(mapId) {
    try { return localStorage.getItem('xd-best-' + mapId) || null; } catch (e) { return null; }
  }
  setBest(mapId, text) {
    try { localStorage.setItem('xd-best-' + mapId, text); } catch (e) { /* ignore */ }
  }

  _buildDeployBar() {
    const groups = { block: $('grp-block'), ranged: $('grp-ranged'), support: $('grp-support') };
    this.cards = {};
    const towerKeys = { firewall: 'Q', honeypot: 'W', gap: 'E', interceptor: 'R', sandbox: 'T', repair: 'Y' };
    const itemKeys = { isolator: 'Z', downgrade: 'X', restore: 'C' };
    for (const [type, def] of Object.entries(TOWERS)) {
      const card = document.createElement('div');
      card.className = 'card';
      card.dataset.type = type;
      const cost = def.cost;
      const placeText = { firewall: '链路/节点', honeypot: '链路', gap: '节点', interceptor: '平台', sandbox: '平台', repair: '平台' }[type] || '';
      card.innerHTML = `<span class="hotkey">${towerKeys[type] || ''}</span>` + `${ICONS[type]}<div class="cname">${def.name}</div>
        <div class="ccost">${cost.compute ? `<span class="c">${cost.compute}算力</span>` : ''}${cost.intel ? `<span class="i">${cost.intel}情报</span>` : ''}</div>
        <div class="cplace">${placeText}</div>`;
      card.title = def.desc + (def.nodeCost ? `（节点部署：${def.nodeCost.compute}算力${def.nodeCost.intel ? '+' + def.nodeCost.intel + '情报' : ''}）` : '');
      groups[def.cls].appendChild(card);
      this.cards[type] = card;
    }
    const ib = $('itembar');
    this.itemCards = {};
    for (const [id, item] of Object.entries(ITEMS)) {
      const card = document.createElement('div');
      card.className = 'card item-card';
      card.dataset.item = id;
      const placeText = { isolator: '交换节点', downgrade: '链路区域', restore: '友方塔' }[id] || '';
      card.innerHTML = `<span class="hotkey">${itemKeys[id] || ''}</span>` + `${ICONS[id]}<div class="cname">${item.name}</div>
        <div class="ccost"><span class="${item.res === 'intel' ? 'i' : 'c'}">${item.cost}${item.res === 'intel' ? '情报' : '算力'}</span></div>
        <div class="cplace">${placeText} · 冷却${item.cd}s</div>
        <div class="cd-cd hidden"></div>`;
      card.title = item.desc + `（冷却 ${item.cd}s）`;
      ib.appendChild(card);
      this.itemCards[id] = card;
    }
  }

  // ---------- 屏幕 ----------
  showScreen(name) {
    this.screen = name;
    for (const id of ['screen-title', 'screen-levels', 'screen-demos', 'screen-codex', 'screen-settings', 'screen-help', 'screen-pause', 'screen-result']) {
      $(id).classList.toggle('hidden', id !== 'screen-' + name);
    }
    $('hud').classList.toggle('hidden', name !== 'game' && name !== 'demo' && name !== 'pause');
    $('forecast').classList.toggle('hidden', name === 'demo');
    if (name !== 'game' && name !== 'demo') {
      $('demo-exit').classList.add('hidden');
      $('demo-title').classList.add('hidden');
    }
    this.onScreen?.(name);
  }

  // ---------- 绑定对局 ----------
  bindGame(game) {
    this.game = game;
    this.sel = null;
    this._logCount = 0;
    $('log-body').innerHTML = '';
    $('sp-body').innerHTML = '';
    $('selpanel').classList.add('hidden');
    $('subtitle').innerHTML = '';
    $('toast').innerHTML = '';
    this.setSpeedButtons(game.speed, game.paused);
    this.updateForecast(game, true);
    this.update(game, 0);
  }

  setSpeedButtons(speed, paused) {
    document.querySelectorAll('[data-speed]').forEach(b => {
      b.classList.toggle('active', !paused && parseInt(b.dataset.speed) === speed);
    });
    $('btn-pause').classList.toggle('active', paused);
    $('btn-pause').textContent = paused ? '▶' : 'II';
  }

  // ---------- 每帧更新 ----------
  update(game, dt) {
    if (!game || (this.screen !== 'game' && this.screen !== 'demo')) return;
    $('val-compute').textContent = Math.floor(game.compute);
    $('val-intel').textContent = Math.floor(game.intel);
    const integ = Math.max(0, game.integrity);
    $('val-integrity').textContent = Math.ceil(integ);
    const fill = $('integrity-fill');
    fill.style.width = integ + '%';
    fill.className = 'integrity-fill' + (integ <= 25 ? ' crit' : integ <= 55 ? ' warn' : '');
    const total = WAVES[game.mapId].length;
    const remainCount = game.spawnQueue.length + g_enemiesAlive(game);
    $('wave-chip').innerHTML = game.phase === 'prep' ? (game.phaseTimer > 9999 ? '自由布防' : `准备中 <b>${Math.ceil(game.phaseTimer)}</b>s`) :
      game.phase === 'break' ? `波次间歇 <b>${Math.ceil(game.phaseTimer)}</b>s` :
      `波次 <b>${game.waveIndex + 1}</b> / ${total} · 剩余 <b>${remainCount}</b>`;
    // 卡片可用性
    for (const [type, card] of Object.entries(this.cards)) {
      const def = TOWERS[type];
      const afford = game.compute >= (def.cost.compute ?? 0) && game.intel >= (def.cost.intel ?? 0);
      card.classList.toggle('disabled', !afford);
    }
    for (const [id, card] of Object.entries(this.itemCards)) {
      const item = ITEMS[id];
      const cdLeft = Math.max(0, (game.itemCd?.[id] ?? 0) - game.time);
      const afford = item.res === 'intel' ? game.intel >= item.cost : game.compute >= item.cost;
      card.classList.toggle('disabled', !afford && cdLeft <= 0);
      const cdEl = card.querySelector('.cd-cd');
      if (cdLeft > 0) { cdEl.classList.remove('hidden'); cdEl.textContent = Math.ceil(cdLeft) + 's'; }
      else cdEl.classList.add('hidden');
    }
    // 日志
    if (game.log.length !== this._logCount) {
      this._logCount = game.log.length;
      const body = $('log-body');
      body.innerHTML = game.log.slice(-7).map(l =>
        `<div class="log-line ${l.kind}"><span class="t">[${fmtTime(l.t)}]</span>${l.text}</div>`).join('');
    }
    // 流量预报（节流）
    this._fcTimer -= dt;
    if (this._fcTimer <= 0) { this._fcTimer = 0.5; this.updateForecast(game); }
    // 提前开始按钮（准备/间歇阶段）
    const cw = $('btn-call-wave');
    if (cw) {
      const show = (game.phase === 'prep' || game.phase === 'break') && !game.over;
      cw.classList.toggle('hidden', !show);
      if (show) cw.textContent = `▶ 提前开始（第 ${game.waveIndex + 2} 波）`;
    }
    // 低完整度持续警告暗角
    const vg = $('vignette');
    if (vg) vg.classList.toggle('low', integ > 0 && integ < 30);
    // Boss 血条
    const boss = game.enemies.find(e => e.boss && !e.dead);
    const bb = $('boss-bar');
    if (boss) {
      bb.classList.remove('hidden');
      bb.querySelector('.bb-name').textContent = `${boss.def.name} · ${boss.def.title}`;
      bb.querySelector('.bb-fill').style.width = Math.max(0, boss.hp / boss.maxHp * 100).toFixed(1) + '%';
      const phaseNames = { zhieying: ['', '潜伏', '提权', '破坏'] };
      const pn = phaseNames[boss.type];
      bb.querySelector('.bb-phase').textContent = pn ? '阶段：' + pn[boss.phase] : 'BOSS';
    } else {
      bb.classList.add('hidden');
    }
    // 选中面板
    if (this.sel) this._refreshSelPanel(game);
  }

  updateForecast(game, force = false) {
    const waves = WAVES[game.mapId];
    let idx = game.waveIndex;
    let label = '';
    if (game.phase === 'prep') { idx = 0; label = '下一波 · 第 1 波'; }
    else if (game.phase === 'break') { idx = game.waveIndex + 1; label = `下一波 · 第 ${idx + 1} 波`; }
    else { label = `当前波 · 第 ${game.waveIndex + 1} 波`; }
    if (idx >= waves.length) { $('fc-body').innerHTML = '<div class="fc-empty">全部波次已抵御。</div>'; return; }
    const w = waves[idx];
    let html = `<div class="fc-wave-label">${label}${w.flood ? ' · 洪峰！' : ''}${w.boss ? ' · BOSS' : ''}</div>`;
    const byEntrance = {};
    for (const g of w.groups) {
      (byEntrance[g.e] = byEntrance[g.e] || []).push(g);
    }
    if (w.boss) (byEntrance[{ map1: 'A', map2: 'B', map3: 'A' }[game.mapId]] = byEntrance[{ map1: 'A', map2: 'B', map3: 'A' }[game.mapId]] || []).push({ t: w.boss, n: 1 });
    const colors = { A: '#4fd8ff', B: '#ffb054', C: '#ff5ad8' };
    for (const [e, groups] of Object.entries(byEntrance)) {
      const ent = game.grid.entrances[e];
      html += `<div class="fc-entrance"><div class="fc-head"><span class="fc-dot" style="background:${colors[e]}"></span>入口 ${e}「${ent?.name ?? e}」</div>`;
      for (const g of groups) {
        const def = ENEMIES[g.t] || BOSSES[g.t];
        const icon = ICONS[g.t] || ICONS.worm;
        html += `<div class="fc-row" style="color:${BOSSES[g.t] ? 'var(--red)' : 'inherit'}">${icon}<span>${def.name}</span><span class="n">×${g.n}</span></div>`;
      }
      html += '</div>';
    }
    $('fc-body').innerHTML = html;
  }

  // ---------- 提示 ----------
  toast(text, kind = '', dur = 2.2) {
    const el = document.createElement('div');
    el.className = 'toast-item ' + kind;
    el.textContent = text;
    $('toast').appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 0.4s'; setTimeout(() => el.remove(), 400); }, dur * 1000);
    while ($('toast').children.length > 4) $('toast').firstChild.remove();
  }

  banner(text, cls = '', dur = 1.8) {
    const b = $('wave-banner');
    b.textContent = text;
    b.className = 'show ' + cls;
    clearTimeout(this._bannerT);
    this._bannerT = setTimeout(() => { b.className = cls; }, dur * 1000);
  }

  subtitle(text) {
    $('subtitle').innerHTML = text ? `<div class="subtitle-line">${text}</div>` : '';
  }

  // ---------- 选中面板 ----------
  select(sel) {
    this.sel = sel;
    if (!sel) { $('selpanel').classList.add('hidden'); return; }
    $('selpanel').classList.remove('hidden');
    this._refreshSelPanel(this.game);
  }

  _refreshSelPanel(game) {
    if (!game || !this.sel) return;
    const body = $('sp-body');
    const sel = this.sel;
    if (sel.kind === 'tower') {
      const t = game.towers.find(x => x.id === sel.id);
      if (!t) { this.select(null); return; }
      const def = TOWERS[t.type];
      const lvlDef = t.level === 2 ? (def.levels ? def.levels[1] : def.branches?.[t.branch] ?? def) : (def.levels ? def.levels[0] : def);
      let html = `<h4>${def.name}</h4><div class="sp-sub">LV.${t.level}${t.branch ? ' · ' + def.branches[t.branch].name : ''} · (${t.x},${t.y})</div>`;
      html += `<div class="sp-hp"><div style="width:${(t.hp / t.maxHp * 100).toFixed(0)}%;background:${t.hp / t.maxHp > 0.5 ? 'var(--green)' : t.hp / t.maxHp > 0.25 ? 'var(--amber)' : 'var(--red)'}"></div></div>`;
      html += `<div class="sp-row"><span class="k">生命</span><span class="v">${Math.ceil(t.hp)} / ${t.maxHp}</span></div>`;
      if (t.shield > 0) html += `<span class="sp-tag shield">护盾 ${Math.ceil(t.shield)}</span>`;
      if (t.encrypted > 0) html += `<span class="sp-tag enc">加密 ${t.encrypted.toFixed(1)}s</span>`;
      const stats = [];
      if (def.dmg) stats.push(['攻击', t.level === 2 && def.levels ? def.levels[1].dmg : (t.branch ? def.branches[t.branch].dmg : def.dmg)]);
      if (def.range) stats.push(['射程', (t.branch ? def.branches[t.branch].range : t.level === 2 && def.levels ? def.levels[1].range : def.range) + ' 格']);
      if (def.block) stats.push(['阻挡', t.level === 2 ? def.levels[1].block : def.block]);
      if (def.heal) stats.push(['治疗', (t.level === 2 ? def.levels[1].heal : def.heal) + '/s']);
      if (def.taunt) stats.push(['诱敌范围', (t.branch === 'a' ? def.branches.a.taunt : def.taunt) + ' 格']);
      for (const [k, v] of stats) html += `<div class="sp-row"><span class="k">${k}</span><span class="v">${v}</span></div>`;
      html += `<div class="sp-row"><span class="k">击杀 / 伤害</span><span class="v">${t.kills} / ${Math.round(t.dmgDealt)}</span></div>`;
      html += `<div class="sp-desc">${def.desc}</div>`;
      if (t.branch && def.branches) html += `<div class="sp-desc" style="color:var(--amber)">分支「${def.branches[t.branch].name}」：${def.branches[t.branch].desc}</div>`;
      // 操作按钮
      html += '<div class="sp-actions">';
      if (t.level < 2) {
        if (def.branches) {
          html += `<div class="branch-choice" style="width:100%">
            <button class="btn small" data-act="upgrade" data-branch="a">${def.branches.a.name}<br><span style="font-size:10px;color:var(--text-dim)">${def.upCost.compute}算力${def.upCost.intel ? '+' + def.upCost.intel + '情报' : ''}</span></button>
            <button class="btn small" data-act="upgrade" data-branch="b">${def.branches.b.name}<br><span style="font-size:10px;color:var(--text-dim)">${def.upCost.compute}算力${def.upCost.intel ? '+' + def.upCost.intel + '情报' : ''}</span></button>
          </div>`;
        } else {
          html += `<button class="btn small" data-act="upgrade">升级 2 级（${def.upCost.compute}算力${def.upCost.intel ? '+' + def.upCost.intel + '情报' : ''}）</button>`;
        }
      }
      if (def.skill) {
        const cd = Math.max(0, t.skillCd);
        html += `<button class="btn small" data-act="skill" ${cd > 0 ? 'disabled' : ''}>${def.skill.name}${cd > 0 ? ' (' + Math.ceil(cd) + 's)' : ''}</button>`;
      }
      html += `<button class="btn small danger" data-act="sell">撤下（退还 ${Math.floor(t.invest.compute * 0.6)} 算力）</button>`;
      html += '</div>';
      body.innerHTML = html;
      body.querySelectorAll('[data-act]').forEach(b => {
        b.addEventListener('click', () => {
          this.audio.play('click');
          this.onAction?.('towerAction', b.dataset.act, t.id, b.dataset.branch);
        });
      });
    } else if (sel.kind === 'enemy') {
      const e = game.enemies.find(x => x.id === sel.id);
      if (!e) { this.select(null); return; }
      const def = e.def;
      let html = `<h4 style="color:${e.boss ? 'var(--red)' : '#eaf6ff'}">${def.name}${e.boss ? ' · BOSS' : ''}</h4><div class="sp-sub">${def.title ?? '威胁单位'} · HP ${Math.ceil(e.hp)}/${e.maxHp}</div>`;
      html += `<div class="sp-hp"><div style="width:${(e.hp / e.maxHp * 100).toFixed(0)}%;background:var(--red)"></div></div>`;
      if (e.shield > 0) html += `<span class="sp-tag shield">护盾 ${Math.ceil(e.shield)}</span>`;
      if (e.disguised) html += `<span class="sp-tag reveal" style="color:var(--amber);border-color:var(--amber)">伪装中</span>`;
      else if (e.revealed) html += `<span class="sp-tag reveal">已显形</span>`;
      if (e.slowT > 0) html += `<span class="sp-tag slow">减速</span>`;
      if (e.rooted > 0) html += `<span class="sp-tag slow">被诱捕</span>`;
      if (e.blockedBy) html += `<span class="sp-tag enc">被阻挡</span>`;
      if (e.boss && e.type === 'zhieying') html += `<div class="sp-row"><span class="k">阶段</span><span class="v">${['', '潜伏', '提权', '破坏'][e.phase]}</span></div>`;
      html += `<div class="sp-row"><span class="k">速度</span><span class="v">${e.baseSpeed} 格/s</span></div>`;
      html += `<div class="sp-row"><span class="k">悬赏</span><span class="v">${def.bounty} 算力</span></div>`;
      html += `<div class="sp-desc">${def.desc}</div>`;
      body.innerHTML = html;
    } else if (sel.kind === 'cell') {
      const { x, y } = sel;
      const c = game.grid.at(x, y);
      const names = { '#': '链路', '=': '旧链路', 'P': '设备平台', 'N': '交换节点', 'O': '障碍', 'G': '气隙', '~': '公网流', '.': '虚空' };
      let html = `<h4>${names[c] ?? '地块'} <span style="font-size:12px;color:var(--text-dim)">(${x},${y})</span></h4>`;
      const node = game.grid.nodeByKey.get(x + ',' + y);
      if (node) {
        const st = game.nodeState.get(node.key);
        html += `<div class="sp-sub">${node.name}</div>`;
        html += `<div class="sp-row"><span class="k">通行状态</span><span class="v" style="color:${st.isolated ? 'var(--red)' : 'var(--green)'}">${st.isolated ? '已隔离' : '直通'}</span></div>`;
        if (!st.isolated && game.time < st.cooldownUntil) html += `<div class="sp-row"><span class="k">隔离间隔</span><span class="v">${Math.ceil(st.cooldownUntil - game.time)}s</span></div>`;
        if (st.isolated && st.isolator) html += `<div class="sp-row"><span class="k">隔离器</span><span class="v">${Math.ceil(st.isolator.hp)} HP / ${Math.max(0, Math.ceil(st.isolator.until - game.time))}s</span></div>`;
        html += `<div class="sp-desc">在节点上部署防火墙或网闸、或使用应急隔离器可隔离该节点；确认前可预览各入口新路线。</div>`;
      } else {
        const help = TERRAIN_HELP.find(h => h.name === names[c]);
        if (help) html += `<div class="sp-desc">${help.desc}</div>`;
      }
      const tId = game.towerAtCell.get(x + ',' + y);
      if (tId) html += `<div class="sp-desc" style="color:var(--cyan)">此处部署有塔，点击塔体可检视。</div>`;
      body.innerHTML = html;
    }
  }

  // ---------- 结算 ----------
  showResult(game) {
    const won = game.won;
    $('result-title').textContent = won ? '事件报告 · 守护成功' : '事件报告 · 中枢沦陷';
    $('result-title').className = won ? 'win' : 'lose';
    $('result-sub').textContent = `${game.def.name} · ${won ? '全部波次已抵御' : '中枢完整度归零'} · 用时 ${fmtTime(game.time)}`;
    const s = game.stats;
    const rows = [
      ['抵御波次', `${s.waves} / ${WAVES[game.mapId].length}`],
      ['击杀敌人', s.kills],
      ['突破泄漏', s.leaked],
      ['建造塔', s.built],
      ['损失塔', s.lost],
      ['获得算力', Math.round(s.computeEarned)],
      ['获得情报', Math.round(s.intelEarned)],
      ['中枢完整度', Math.ceil(game.integrity) + '%'],
    ];
    $('result-grid').innerHTML = rows.map(([k, v]) => `<div class="rg-row"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('');
    this.showScreen('result');
    if (won) {
      const best = this._getBest(game.mapId);
      const score = `全清 · 完整度 ${Math.ceil(game.integrity)}%`;
      if (!best || game.integrity > (parseInt(best.match(/(\d+)%/)?.[1] ?? '0'))) this.setBest(game.mapId, score);
    }
  }

  // ---------- 图鉴 ----------
  _buildCodex() {
    const tabs = [
      { id: 'devices', name: '设备手册' },
      { id: 'threats', name: '威胁档案' },
      { id: 'field', name: '战场与状态' },
    ];
    const tabBar = $('codex-tabs');
    tabBar.innerHTML = '';
    this.codexTab = 'devices';
    for (const t of tabs) {
      const b = document.createElement('div');
      b.className = 'codex-tab' + (t.id === this.codexTab ? ' active' : '');
      b.textContent = t.name;
      b.addEventListener('click', () => { this.audio.play('click'); this.codexTab = t.id; this._renderCodex(); document.querySelectorAll('.codex-tab').forEach(x => x.classList.toggle('active', x === b)); });
      tabBar.appendChild(b);
    }
    this._renderCodex();
  }

  _renderCodex() {
    const body = $('codex-body');
    if (this.codexTab === 'devices') {
      let html = '<div class="codex-grid">';
      for (const [type, def] of Object.entries(TOWERS)) {
        html += `<div class="codex-entry"><div class="ce-head">${ICONS[type]}<div><h4>${def.name}</h4><div class="ce-sub">${{ block: '阻挡类', ranged: '远程类', support: '支援类' }[def.cls]} · 部署：${def.place.map(p => ({ link: '链路', node: '节点', platform: '平台' }[p])).join('/')}</div></div></div>
          <div class="ce-desc">${def.desc}</div>
          <div class="ce-stats"><span>费用 <b>${def.cost.compute ?? 0}算力${def.cost.intel ? '+' + def.cost.intel + '情报' : ''}</b></span><span>生命 <b>${def.hp}</b></span>${def.dmg ? `<span>攻击 <b>${def.dmg}</b></span>` : ''}${def.range ? `<span>射程 <b>${def.range}格</b></span>` : ''}${def.block ? `<span>阻挡 <b>${def.block}</b></span>` : ''}${def.heal ? `<span>治疗 <b>${def.heal}/s</b></span>` : ''}</div>
          ${def.skill ? `<div class="ce-branch"><b>技能「${def.skill.name}」</b>（冷却 ${def.skill.cd}s）：${def.skill.desc}</div>` : ''}
          ${def.branches ? `<div class="ce-branch"><b>分支 A「${def.branches.a.name}」</b>：${def.branches.a.desc}<br><b>分支 B「${def.branches.b.name}」</b>：${def.branches.b.desc}</div>` : ''}
          ${def.tip ? `<div class="ce-desc" style="margin-top:6px;color:var(--amber)">${def.tip}</div>` : ''}
        </div>`;
      }
      for (const [id, item] of Object.entries(ITEMS)) {
        html += `<div class="codex-entry"><div class="ce-head">${ICONS[id]}<div><h4>${item.name}</h4><div class="ce-sub">道具 · 冷却 ${item.cd}s</div></div></div>
          <div class="ce-desc">${item.desc}</div>
          <div class="ce-stats"><span>消耗 <b>${item.cost}${item.res === 'intel' ? '情报' : '算力'}</b></span></div></div>`;
      }
      html += '</div>';
      body.innerHTML = html;
    } else if (this.codexTab === 'threats') {
      let html = '<div class="codex-grid">';
      for (const [type, def] of Object.entries(ENEMIES)) {
        html += `<div class="codex-entry"><div class="ce-head">${ICONS[type] || ICONS.worm}<div><h4>${def.name}</h4><div class="ce-sub">${def.flying ? '飞行单位' : '地面单位'}</div></div></div>
          <div class="ce-desc">${def.desc}</div>
          <div class="ce-stats"><span>生命 <b>${def.hp}</b></span><span>速度 <b>${def.speed}格/s</b></span><span>悬赏 <b>${def.bounty}算力</b></span><span>泄漏伤害 <b>${def.leak}</b></span></div></div>`;
      }
      for (const [type, def] of Object.entries(BOSSES)) {
        const mapName = MAPS.find(m => m.id === def.map)?.name;
        html += `<div class="codex-entry" style="border-color:rgba(255,90,106,0.4)"><div class="ce-head" style="color:var(--red)">${ICONS[type]}<div><h4 style="color:var(--red)">${def.name}</h4><div class="ce-sub">BOSS · ${mapName} 第 ${def.wave} 波 · ${def.title}</div></div></div>
          <div class="ce-desc">${def.desc}</div>
          <div class="ce-stats"><span>生命 <b>${def.hp}</b></span><span>悬赏 <b>${def.bounty}算力+${def.intelBounty}情报</b></span></div></div>`;
      }
      html += '</div>';
      body.innerHTML = html;
    } else {
      let html = '<div class="codex-grid">';
      for (const h of TERRAIN_HELP) {
        html += `<div class="codex-entry"><div class="ce-head"><div><h4>${h.name}</h4></div></div><div class="ce-desc">${h.desc}</div></div>`;
      }
      for (const h of STATUS_HELP) {
        html += `<div class="codex-entry"><div class="ce-head"><div><h4 style="color:var(--amber)">${h.name}</h4></div></div><div class="ce-desc">${h.desc}</div></div>`;
      }
      html += '</div>';
      body.innerHTML = html;
    }
  }

  // ---------- 合成鼠标（演示） ----------
  setFakeCursor(x, y, visible) {
    const c = $('fake-cursor');
    c.classList.toggle('hidden', !visible);
    if (visible) {
      c.style.left = x + 'px';
      c.style.top = y + 'px';
      if (!c.innerHTML) c.innerHTML = `<svg viewBox="0 0 24 24"><path d="M4 2l14 9-6 1.5L9 20z" fill="#eaf6ff" stroke="#0a1420" stroke-width="1.2"/></svg>`;
    }
  }
  fakeClick(x, y) {
    const c = $('fake-cursor');
    const r = document.createElement('div');
    r.className = 'click-ripple';
    r.style.left = (x - 4) + 'px'; r.style.top = (y - 2) + 'px';
    r.style.position = 'fixed';
    document.getElementById('ui').appendChild(r);
    setTimeout(() => r.remove(), 500);
    this.audio.play('click');
  }

  showDragGhost(html, x, y) {
    const g = $('drag-ghost');
    g.innerHTML = html;
    g.classList.remove('hidden');
    g.style.left = (x - 35) + 'px';
    g.style.top = (y - 50) + 'px';
  }
  hideDragGhost() { $('drag-ghost').classList.add('hidden'); }

  setDemoChrome(title, showExit) {
    $('demo-title').textContent = title;
    $('demo-title').classList.toggle('hidden', !title);
    $('demo-exit').classList.toggle('hidden', !showExit);
  }
}

function g_enemiesAlive(game) {
  let n = 0;
  for (const e of game.enemies) if (!e.dead) n++;
  return n;
}
