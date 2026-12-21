/* DOM 界面：关卡选择、战斗 HUD、图鉴、简报、暂停、事件报告、演示字幕与虚拟光标 */
(function (global) {
  'use strict';
  const CG = global.CG || (global.CG = {});
  const C = CG.CONFIG, I = CG.icon, WORLD = CG.WORLD;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function fmtTime(t) { t = Math.max(0, Math.floor(t)); const m = Math.floor(t / 60), s = t % 60; return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s; }
  function num(n) { return Math.round(n).toLocaleString('en-US'); }
  function pct(a, b) { return Math.max(0, Math.min(100, b > 0 ? a / b * 100 : 0)); }

  function miniMapSVG(mapDef) {
    const rows = mapDef.rows, W = rows[0].length, H = rows.length, s = 11, pad = 4;
    const acc = '#' + new THREE.Color(mapDef.palette.accent).getHexString();
    const oldCol = '#ffb14a';
    const ent = C.ENTRY_CSS, exitCol = '#8cffc1';
    let out = `<svg viewBox="0 0 ${W * s + pad * 2} ${H * s + pad * 2}" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg"><g transform="translate(${pad},${pad})">`;
    // links
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const ch = rows[z][x]; if (!'LOABCNXY'.includes(ch)) continue;
      const col = ch === 'O' ? oldCol : acc;
      if (x + 1 < W && 'LOABCNXY'.includes(rows[z][x + 1])) out += `<line x1="${x * s + s / 2}" y1="${z * s + s / 2}" x2="${(x + 1) * s + s / 2}" y2="${z * s + s / 2}" stroke="${col}" stroke-opacity=".34" stroke-width="1.1"/>`;
      if (z + 1 < H && 'LOABCNXY'.includes(rows[z + 1][x])) out += `<line x1="${x * s + s / 2}" y1="${z * s + s / 2}" x2="${x * s + s / 2}" y2="${(z + 1) * s + s / 2}" stroke="${col}" stroke-opacity=".34" stroke-width="1.1"/>`;
    }
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const ch = rows[z][x]; const cx = x * s + s / 2, cy = z * s + s / 2;
      if (ch === '.') { if ((x + z) % 4 === 0) out += `<circle cx="${cx}" cy="${cy}" r=".7" fill="${acc}" opacity=".2"/>`; continue; }
      if (ch === 'P') { out += `<polygon points="${cx},${cy - 3.8} ${cx + 3.8},${cy} ${cx},${cy + 3.8} ${cx - 3.8},${cy}" fill="none" stroke="${acc}" stroke-opacity=".62" stroke-width="1.1"/><circle cx="${cx}" cy="${cy}" r="1.15" fill="${acc}" opacity=".7"/>`; continue; }
      if (ch === 'N') { out += `<circle cx="${cx}" cy="${cy}" r="5" fill="#071321" stroke="${acc}" stroke-width="1.7"/><circle cx="${cx}" cy="${cy}" r="2" fill="${acc}"/>`; continue; }
      if ('ABC'.includes(ch)) { out += `<rect x="${cx - 4.2}" y="${cy - 4.2}" width="8.4" height="8.4" rx="2" fill="${ent[ch]}" stroke="#fff" stroke-opacity=".7" stroke-width=".8"/><text x="${cx}" y="${cy + 3}" text-anchor="middle" font-size="8" font-family="Bahnschrift,sans-serif" font-weight="800" fill="#04131d">${ch}</text>`; continue; }
      if ('XY'.includes(ch)) { out += `<polygon points="${cx},${cy - 5.2} ${cx + 5.2},${cy} ${cx},${cy + 5.2} ${cx - 5.2},${cy}" fill="${ch === 'X' ? '#8cffc1' : '#ff8f7a'}" stroke="#fff" stroke-opacity=".65" stroke-width=".8"/><text x="${cx}" y="${cy + 2.8}" text-anchor="middle" font-size="7.5" font-family="Bahnschrift,sans-serif" font-weight="800" fill="#04131d">${ch}</text>`; continue; }
      const isOld = ch === 'O';
      out += `<rect x="${cx - 4.1}" y="${cy - 4.1}" width="8.2" height="8.2" rx="1.6" fill="${isOld ? 'rgba(255,160,70,.16)' : 'rgba(95,231,255,.12)'}" stroke="${isOld ? oldCol : acc}" stroke-opacity="${isOld ? '.8' : '.5'}" stroke-width="1"/>`;
      if (isOld) out += `<path d="M${cx - 2.2} ${cy - 1.4}l2.2 2.6 2.2-2.6M${cx - 2.2} ${cy + 1.2}l2.2 2.6 2.2-2.6" fill="none" stroke="${oldCol}" stroke-width="1" opacity=".8"/>`;
    }
    out += '</g></svg>';
    return out;
  }

  class GameUI {
    constructor(app) {
      this.app = app;
      this.root = $('#uiRoot');
      this.branchChoice = null;
      this.codexState = { tab: 'equipment', group: 'towers', id: 'firewall', level: 1, branch: 'pierce', phase: 0, trojanHidden: true };
      this.codexOpen = false;
      this.modalType = null;
      this.logSeq = 0;
      this.forecastKey = ''; this.selSig = ''; this.bossSig = ''; this.cardSig = ''; this.tagKey = '';
      this.tagDom = [];
      this.lastCaption = '';
      this.toasts = [];
      this.branchDoneFor = {};
      this.build();
    }

    build() {
      this.root.innerHTML = `
        <div id="bootScreen">
          <div class="boot-logo">${I('logo')}</div>
          <div class="boot-title">汐域 · 守护进程控制台</div>
          <div class="boot-sub">SYNCHRONIZING PROTOCOL LAYERS // 正在接入网络战场</div>
          <div class="boot-bar"><div class="boot-bar-fill"></div></div>
        </div>
        <div id="menuScreen" class="hidden">
          <div class="menu-topbar interactive">
            <div class="menu-brand">
              <div class="logo">${I('logo')}</div>
              <div><div class="brand-main">汐域 · 守护进程控制台</div><div class="brand-sub">XIYU AUTONOMOUS SYSTEM // DEFENSE OS 4.1</div></div>
            </div>
            <div class="menu-top-meta">
              <div class="top-status"><span class="dot"></span><span>自治域在线</span><span>·</span><span>3 个战区</span><span>·</span><span>中枢协议已同步</span></div>
              <div class="sound-inline"><button class="icon-btn" data-action="toggle-mute" title="静音 / 取消静音">${I('volume')}</button><input type="range" min="0" max="100" value="78" data-volume="main" aria-label="音量"><span class="mono" style="font-size:.62rem;color:var(--muted);min-width:2rem;text-align:right" data-vol-label>78%</span></div>
            </div>
          </div>
          <div class="menu-body">
            <section class="menu-hero">
              <div class="hero-kicker">NETWORK SECURITY // DYNAMIC ROUTING TD</div>
              <div class="hero-title-wrap">
                <div class="hero-logo">${I('logo')}</div>
                <h1 class="hero-title">网络安全<br>攻防战</h1>
              </div>
              <div class="hero-sub"><span>动态路由塔防</span><span class="tag">3D · 实时路由 · 6 塔 6 敌 3 BOSS</span></div>
              <div class="hero-divider"></div>
              <p class="hero-story">自治域<strong>「汐域」</strong>遭攻击组织<strong class="hl">「蛰影」</strong>入侵。蠕虫、木马、勒索软件与僵尸网络混在正常流量里，沿着悬浮网络的链路涌向保存全域数据的<strong>中枢</strong>。<br>你是汐域的<strong class="hl2">守护进程</strong>：部署六类设备、隔离交换节点、投下应急协议，在每一次路由收敛中重新分配火力与代价——<strong>链路既承载入侵，也必须维持连通</strong>。</p>
              <div class="hero-actions">
                <button class="btn primary" data-action="open-codex" data-tab="equipment">${I('book')}设备手册</button>
                <button class="btn secondary" data-action="open-codex" data-tab="threat">${I('radar')}威胁档案</button>
              </div>
              <div class="hero-note">${I('hint')}<span>选择右侧战区直接进入布防 · 拖放设备到战场 · 改变节点通行状态即可实时改道</span></div>
            </section>
            <section class="menu-select">
              <div class="menu-head-row">
                <div><div class="section-kicker">THEATER SELECT // 关卡选择</div><div class="section-title">选择防守战区</div></div>
                <div class="section-note">三张地图具有不同的网络结构、Boss 与布防关系<br>点击战区卡片即可进入任务简报</div>
              </div>
              <div class="theater-cards" id="theaterCards"></div>
              <div class="demo-strip">
                <div class="demo-strip-head">
                  <div class="demo-strip-title">${I('film')}实战演示 <span class="demo-strip-sub">// 游戏逻辑实时演出 · 三段共 56 秒</span></div>
                  <div class="demo-strip-sub">可随时退出 · 视角随战斗区域移动</div>
                </div>
                <div class="demo-cards" id="demoCards"></div>
              </div>
            </section>
          </div>
          <div class="menu-footer">
            <div class="keys"><span><kbd>中键</kbd> 环绕</span><span><kbd>Shift</kbd> + <kbd>中键</kbd> 平移</span><span><kbd>滚轮</kbd> 缩放</span><span><kbd>左键</kbd> 点选 / 拖放部署</span></div>
            <div>XIYU DEFENSE OS // BUILD 2025.04 // 声音由 WebAudio 实时合成</div>
          </div>
        </div>

        <div id="battleScreen" class="hidden">
          <div class="topbar">
            <div class="tb-brand">
              <div class="tb-logo">${I('logo')}</div>
              <div style="min-width:0"><div class="tb-map-name" id="tbMapName">分段内网 <span class="net">企业内网</span></div><div class="tb-map-sub" id="tbMapSub">SEGMENTED INTRANET // 14 WAVES</div></div>
            </div>
            <div class="tb-metrics">
              <div class="res-chip compute"><div class="rc-ico">${I('compute')}</div><div class="rc-body"><span class="rc-label">算力 // COMPUTE</span><span class="rc-value" id="computeVal">0</span></div></div>
              <div class="res-chip intel"><div class="rc-ico">${I('intel')}</div><div class="rc-body"><span class="rc-label">情报 // INTEL</span><span class="rc-value" id="intelVal">0</span></div></div>
              <div class="integrity-chip"><div class="integrity-top"><span class="integrity-label">${I('integrity')}中枢完整度 // CORE INTEGRITY</span><span class="integrity-val" id="integrityVal">100%</span></div><div class="integrity-bar"><div class="integrity-fill" id="integrityFill" style="width:100%"></div><div class="integrity-segs"></div></div></div>
              <div class="wave-chip" id="waveChip"><div class="wave-top">${I('wave')}<span>WAVE // 波次</span></div><div class="wave-main"><span id="waveText">第 1 / 14 波</span><span class="total" id="waveSub"></span></div><div class="wave-progress"><div class="wave-progress-fill" id="waveProgress"></div></div><button class="btn tiny primary wave-start-btn" data-action="wave-start" id="waveStartBtn">开始下一波</button></div>
            </div>
            <div class="tb-controls">
              <div class="demo-top-badge"><span class="dot"></span><span id="demoBadgeText">实战演示</span></div>
              <button class="icon-btn speed-btn normal-ctrl" data-action="speed" id="speedBtn" title="切换游戏速度"><span id="speedVal">1×</span></button>
              <button class="icon-btn normal-ctrl" data-action="pause" id="pauseBtn" title="暂停 / 继续 (Space)">${I('pause')}</button>
              <button class="icon-btn normal-ctrl" data-action="reset-view" title="回到默认视角 (R)">${I('reset')}</button>
              <button class="icon-btn normal-ctrl" data-action="toggle-mute" title="静音 / 取消静音 (M)">${I('volume')}</button>
              <button class="icon-btn menu-btn normal-ctrl" data-action="menu" title="系统菜单 (Esc)">${I('menu')}<span>菜单</span></button>
              <button class="icon-btn menu-btn demo-exit-btn" data-action="exit-demo" title="退出演示 (Esc)">${I('close')}<span>退出演示</span></button>
            </div>
          </div>
          <div id="demoProgress" class="demo-progress hidden"><div class="demo-progress-fill" id="demoProgressFill"></div></div>
          <div id="bossHud" class="boss-hud hidden"></div>
          <div id="dangerVignette" class="danger-vignette"></div>
          <div id="threatIntro" class="threat-intro hidden"></div>
          <div class="right-col">
            <section class="panel forecast-panel">
              <div class="panel-head"><div class="panel-title"><span class="bar"></span>${I('radar')}流量预报<span class="panel-tag" id="forecastTag">WAVE 01</span></div><span class="panel-tag">TRAFFIC FORECAST</span></div>
              <div class="panel-body forecast-body" id="forecastBody"></div>
            </section>
            <section class="panel selection-panel">
              <div class="panel-head"><div class="panel-title"><span class="bar"></span><span id="selectionTitle">${I('cursor')}目标档案</span></div><span class="panel-tag" id="selectionTag">INSPECTOR</span></div>
              <div class="panel-body" id="selectionBody"></div>
            </section>
          </div>
          <div class="log-panel">
            <div class="log-head">${I('settings')}<span>系统日志 // /var/log/xiyu</span><span class="live">LIVE</span></div>
            <div class="log-body" id="logBody"></div>
          </div>
          <div class="bottom-dock">
            <div class="dock-group towers">
              <div class="dock-label">${I('compute')}<span>部署阵列 // DEPLOY</span><span class="dl-count">拖放到战场，或点击后选择位置</span></div>
              <div class="cards-row" id="towerCards"></div>
            </div>
            <div class="dock-group items">
              <div class="dock-label">${I('intel')}<span>应急协议 // PROTOCOLS</span><span class="dl-count">情报 / 算力</span></div>
              <div class="cards-row" id="itemCards"></div>
            </div>
          </div>
          <div id="confirmBar" class="confirm-bar hidden"></div>
          <div id="hintBar" class="hint-bar hidden"></div>
          <div id="routeTags"></div>
        </div>
        <div id="demoLayer" class="demo-layer hidden">
          <div class="demo-meta" id="demoMeta"></div>
          <div class="demo-subtitle" id="demoSubtitle"><div class="ds-cue"></div><div class="ds-text" id="demoSubtitleText"></div></div>
        </div>
        <div id="toasts" class="toasts"></div>
        <div id="hoverTag" class="hover-tag hidden"></div>
        <div id="modalLayer"></div>
        <div id="systemBanner" class="system-banner hidden"></div>
        <div id="cursorLayer" class="hidden"><div class="virtual-cursor" id="virtualCursor"><div class="vc-ripple"></div><div class="vc-arrow">${I('cursor')}</div><div class="vc-tip" id="virtualCursorTip"></div></div></div>
      `;
      this.cache();
      this.renderMenu(this.app ? this.app.activeMenuMapId : null);
      this.renderDockCards();
      this.bindEvents();
    }

    cache() {
      this.el = {
        boot: $('#bootScreen'), menu: $('#menuScreen'), battle: $('#battleScreen'), modal: $('#modalLayer'),
        toasts: $('#toasts'), hoverTag: $('#hoverTag'), routeTags: $('#routeTags'), banner: $('#systemBanner'),
        theaterCards: $('#theaterCards'), demoCards: $('#demoCards'),
        computeVal: $('#computeVal'), intelVal: $('#intelVal'), integrityVal: $('#integrityVal'), integrityFill: $('#integrityFill'),
        waveText: $('#waveText'), waveSub: $('#waveSub'), waveProgress: $('#waveProgress'), waveStartBtn: $('#waveStartBtn'),
        tbMapName: $('#tbMapName'), tbMapSub: $('#tbMapSub'), speedVal: $('#speedVal'), pauseBtn: $('#pauseBtn'), speedBtn: $('#speedBtn'),
        forecastTag: $('#forecastTag'), forecastBody: $('#forecastBody'), selectionTitle: $('#selectionTitle'), selectionTag: $('#selectionTag'), selectionBody: $('#selectionBody'),
        logBody: $('#logBody'), towerCards: $('#towerCards'), itemCards: $('#itemCards'), confirmBar: $('#confirmBar'), hintBar: $('#hintBar'),
        bossHud: $('#bossHud'), demoLayer: $('#demoLayer'), demoMeta: $('#demoMeta'), demoSubtitle: $('#demoSubtitle'), demoSubtitleText: $('#demoSubtitleText'),
        threatIntro: $('#threatIntro'),
        dangerVignette: $('#dangerVignette'),
        demoProgress: $('#demoProgress'), demoProgressFill: $('#demoProgressFill'), demoBadgeText: $('#demoBadgeText'),
        cursorLayer: $('#cursorLayer'), cursor: $('#virtualCursor'), cursorTip: $('#virtualCursorTip')
      };
    }

    bindEvents() {
      this.root.addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-action]'); if (!btn || !this.root.contains(btn)) return;
        const action = btn.dataset.action;
        if (action === 'codex-item') { this.codexSelect(btn.dataset.id, btn.dataset.group); return; }
        if (action === 'codex-tab') { this.codexTab(btn.dataset.tab); return; }
        if (action === 'codex-level') { this.codexState.level = +btn.dataset.level; this.updateCodexContent(); this.app.audio.play('uiClick'); return; }
        if (action === 'codex-branch') { this.codexState.branch = btn.dataset.branch; this.updateCodexContent(); this.app.audio.play('uiClick'); return; }
        if (action === 'codex-phase') { this.codexState.phase = +btn.dataset.phase; this.updateCodexContent(); this.app.audio.play('uiClick'); return; }
        if (action === 'codex-trojan-state') { this.codexState.trojanHidden = btn.dataset.hidden === '1'; this.updateCodexContent(); this.app.audio.play('uiClick'); return; }
        if (action === 'open-codex') { this.openCodex(btn.dataset.tab || 'equipment'); return; }
        if (action === 'close-codex') { this.closeCodex(); return; }
        if (action === 'start-demo') { this.app.startDemo(btn.dataset.run); return; }
        if (action === 'enter-map') { this.app.enterMap(btn.dataset.map); return; }
        if (action === 'upgrade') { this.handleUpgradeClick(btn.dataset.id); return; }
        if (action === 'cancel-branch') { this.branchChoice = null; this.selSig = ''; this.app.audio.play('uiClick'); return; }
        this.app.onUIAction(action, btn.dataset, btn);
      });
      this.root.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        const card = ev.target.closest('.tcard, .item-card'); if (!card) return;
        if (!card.closest('#battleScreen')) return;
        ev.preventDefault();
        this.app.onCardPointerDown(ev, card);
      });
      this.root.addEventListener('pointerover', (ev) => {
        const card = ev.target.closest('.theater-card');
        if (card && !card.classList.contains('active')) this.app.previewMenuMap(card.dataset.map);
        const clicky = ev.target.closest('[data-action], .tcard, .item-card, .demo-card');
        if (clicky && this.app.mode === 'menu' && this.app.audio && this.app.audio.ctx) this.app.audio.play('uiHover', { minGap: 0.06 });
      });
      this.root.addEventListener('input', (ev) => {
        if (ev.target.matches('input[data-volume]')) {
          const v = +ev.target.value / 100; this.app.setVolume(v);
        }
      });
    }

    /* ============================ MENU ============================ */
    renderMenu(activeMapId) {
      if (!this.el.theaterCards) return;
      this.el.theaterCards.innerHTML = C.MAPS.map((m, i) => {
        const tcol = '#' + new THREE.Color(m.palette.accent).getHexString();
        const glow = 'rgba(' + [parseInt(tcol.slice(1, 3), 16), parseInt(tcol.slice(3, 5), 16), parseInt(tcol.slice(5, 7), 16)].join(',') + ',.2)';
        const ent = Object.keys(m.entrances).map((k) => k + ' ' + m.entrances[k]).join(' · ');
        const boss = m.id === 'map1' ? '万傀' : (m.id === 'map2' ? '蜃楼' : '蛰影');
        return `<article class="theater-card interactive ${activeMapId === m.id ? 'active' : ''}" data-action="enter-map" data-map="${m.id}" data-card-map="${m.id}" style="--tc:${glow};--tc-solid:${tcol};--tc-glow:${glow}">
          <div class="tc-top"><span>战区 0${i + 1} // ${esc(m.network)}</span><span class="waves">${m.waves.length} 波</span></div>
          <h3>${esc(m.name)}</h3><div class="tc-en">${esc(m.en)}</div>
          <div class="tc-map">${miniMapSVG(m)}</div>
          <div class="tc-tagline">${esc(m.tagline)}</div>
          <div class="tc-meta"><span>${esc(m.difficulty)} · Boss ${boss}</span><span class="go">进入战区 ${I('play')}</span></div>
        </article>`;
      }).join('');
      this.el.demoCards.innerHTML = C.DEMOS.map((d) => `<button class="demo-card" data-action="start-demo" data-run="${d.id}" title="${esc(d.summary)}">
        <div class="dc-play">${I('play')}</div>
        <div class="dc-body"><div class="dc-title">${esc(d.title)} <span class="dc-tag">DEMO ${d.index + 1} · ${Math.round(d.duration)}s</span></div><div class="dc-sub">${esc(d.subtitle)} · ${esc(d.summary)}</div></div>
      </button>`).join('');
    }
    setActiveMenuMap(mapId) { $$('.theater-card', this.el.theaterCards).forEach((c) => c.classList.toggle('active', c.dataset.map === mapId)); }

    showMenu(activeMapId) {
      this.hideModal(); this.closeCodex(true);
      this.el.boot.classList.add('done');
      this.el.menu.classList.remove('hidden'); this.el.battle.classList.add('hidden');
      this.el.cursorLayer.classList.add('hidden'); this.el.demoLayer.classList.add('hidden'); this.el.bossHud.classList.add('hidden');
      this.el.hintBar.classList.add('hidden'); this.el.confirmBar.classList.add('hidden');
      this.el.routeTags.innerHTML = ''; this.tagKey = ''; this.tagDom = [];
      if (this.el.toasts) { this.el.toasts.innerHTML = ''; this.el.toasts.style.top = ''; }
      this._demoToasts = [];
      if (this.el.hoverTag) this.el.hoverTag.classList.add('hidden');
      this.renderMenu(activeMapId);
    }
    hideMenu() { this.el.menu.classList.add('hidden'); }
    hideBoot() { this.el.boot.classList.add('done'); }

    /* ============================ BATTLE ============================ */
    renderDockCards() {
      const hotT = ['1', '2', '3', '4', '5', '6'], hotI = ['Z', 'X', 'C'];
      this.el.towerCards.innerHTML = C.TOWER_ORDER.map((id, i) => {
        const d = C.TOWER_TYPES[id];
        const intel = d.placement === 'node' && d.nodeIntel ? `<span class="intel">${I('intel')}${d.nodeIntel}</span>` : '';
        return `<div class="tcard accent-${id}" data-card="${id}" data-card-kind="tower" title="${esc(d.name)} · ${esc(d.placementLabel)}\n${esc(d.desc)}">
          <span class="hotkey">${hotT[i]}</span><span class="tier-dot">L2</span>
          <div class="tc-icon">${I(d.icon)}</div><div class="tc-name">${esc(d.name)}</div><div class="tc-role">${esc(d.role)}</div>
          <div class="tc-cost">${I('compute')}${d.costC}${intel}</div>
        </div>`;
      }).join('');
      this.el.itemCards.innerHTML = C.ITEM_ORDER.map((id, i) => {
        const d = C.ITEM_TYPES[id];
        return `<div class="item-card" data-card="${id}" data-card-kind="item" title="${esc(d.name)} · ${esc(d.placeLabel)}\n${esc(d.desc)}">
          <span class="hotkey">${hotI[i]}</span>
          <div class="ic-icon">${I(d.icon)}</div><div class="ic-name">${esc(d.name)}</div><div class="ic-place">${esc(d.placeLabel)}</div><div class="ic-cd">冷却 ${d.cooldown}s</div>
          <div class="tc-cost">${I(d.resource === 'intel' ? 'intel' : 'compute')}${d.cost} ${d.resource === 'intel' ? '情报' : '算力'}</div>
          <div class="cooldown-mask" data-cd-mask="${id}"></div><div class="cooldown-text" data-cd-text="${id}"></div>
        </div>`;
      }).join('');
    }

    resetBattleUI(engine) {
      const map = engine.state.mapDef;
      this.el.battle.classList.remove('hidden', 'demo-mode');
      this.el.menu.classList.add('hidden');
      this.branchChoice = null; this.selSig = ''; this.forecastKey = ''; this.bossSig = ''; this.cardSig = ''; this.tagKey = ''; this.tagDom = [];
      this.logSeq = 0; this.lastCaption = '';
      this.el.logBody.innerHTML = ''; this.el.forecastBody.innerHTML = ''; this.el.selectionBody.innerHTML = '';
      this.el.routeTags.innerHTML = ''; this.el.hideConfirm && this.el.hideConfirm();
      this.el.confirmBar.classList.add('hidden'); this.el.hintBar.classList.add('hidden');
      this.el.battle.classList.remove('has-confirm');
      const appEl0 = document.getElementById('app'); if (appEl0) { appEl0.classList.remove('has-confirm'); appEl0.classList.remove('has-boss'); }
      this.el.bossHud.classList.add('hidden'); this.el.demoLayer.classList.add('hidden');
      if (this.el.dangerVignette) this.el.dangerVignette.classList.remove('on');
      this.clearThreatIntro();
      this.el.cursorLayer.classList.add('hidden'); this.el.demoProgress.classList.add('hidden');
      if (this.el.toasts) { this.el.toasts.innerHTML = ''; this.el.toasts.style.top = ''; }
      this._demoToasts = [];
      if (this.el.hoverTag) this.el.hoverTag.classList.add('hidden');
      this.el.tbMapName.innerHTML = esc(map.name) + ' <span class="net">' + esc(map.network) + '</span>';
      this.el.tbMapSub.textContent = map.en + ' // ' + map.waves.length + ' WAVES // 入口 ' + Object.keys(map.entrances).join('/') + ' → 出口 ' + Object.keys(map.exits).join('/');
      this.el.pauseBtn.innerHTML = I('pause');
      this.el.waveProgress.style.width = '0%';
      this.el.computeVal.textContent = Math.floor(engine.state.resources.compute);
      this.el.intelVal.textContent = Math.floor(engine.state.resources.intel);
      this.el.integrityVal.textContent = Math.round(engine.state.integrity) + '%';
      this.el.integrityFill.style.width = pct(engine.state.integrity, engine.state.maxIntegrity) + '%';
      this._prevC = null; this._prevI = null; this._prevIntegrity = null;
      if (this._pulseTimers) { clearTimeout(this._pulseTimers.compute); clearTimeout(this._pulseTimers.intel); clearTimeout(this._pulseTimers.integrity); this._pulseTimers = {}; }
    }

    setMutedUI(muted) {
      const btns = $$('[data-action="toggle-mute"]', this.root);
      btns.forEach((b) => { b.innerHTML = I(muted ? 'mute' : 'volume'); b.classList.toggle('active', muted); b.title = muted ? '取消静音' : '静音'; });
      const s = muted ? 0 : Math.round(this.app.audio.volume * 100);
      $$('input[data-volume]').forEach((inp) => { inp.value = s; inp.style.setProperty('--val', s + '%'); });
      $$('[data-vol-label]').forEach((l) => { l.textContent = muted ? '静音' : s + '%'; });
    }
    setVolumeUI(vol) {
      const v = Math.round(vol * 100); $$('input[data-volume]').forEach((inp) => { inp.value = v; inp.style.setProperty('--val', v + '%'); }); $$('[data-vol-label]').forEach((l) => { l.textContent = v + '%'; });
    }

    cardElements() { return $$('.tcard, .item-card', this.el.towerCards.parentElement.parentElement); }
    setCardDragging(type, on) { const c = this.root.querySelector(`.tcard[data-card="${type}"], .item-card[data-card="${type}"]`); if (c) c.classList.toggle('dragging', !!on); }
    setCardActiveMode(type, on) { $$('.tcard, .item-card', this.root).forEach((c) => c.classList.toggle('active-mode', !!on && c.dataset.card === type)); }

    updateCards(engine, app) {
      const s = engine.state;
      for (const id of C.TOWER_ORDER) {
        const el = this.root.querySelector(`.tcard[data-card="${id}"]`); if (!el) continue;
        const d = C.TOWER_TYPES[id]; const afford = s.resources.compute >= d.costC;
        el.classList.toggle('unaffordable', !afford);
        el.classList.toggle('active-mode', !!(app.stickyPlacement && app.stickyPlacement.type === id));
      }
      for (const id of C.ITEM_ORDER) {
        const el = this.root.querySelector(`.item-card[data-card="${id}"]`); if (!el) continue;
        const d = C.ITEM_TYPES[id]; const res = d.resource === 'intel' ? s.resources.intel : s.resources.compute; const cd = engine.getItemCooldown(id);
        el.classList.toggle('unaffordable', res < d.cost || cd > 0.001);
        el.classList.toggle('active-mode', !!(app.itemMode && app.itemMode.itemId === id));
        const mask = el.querySelector('.cooldown-mask'), text = el.querySelector('.cooldown-text');
        if (mask) mask.style.height = cd > 0.001 ? Math.min(100, (cd / d.cooldown) * 100) + '%' : '0%';
        if (text) text.textContent = cd > 0.001 ? cd.toFixed(1) + 's' : '';
      }
    }

    updateBattle(engine, app) {
      const s = engine.state;
      // topbar numbers
      const cNow = Math.floor(s.resources.compute), iNow = Math.floor(s.resources.intel);
      this.el.computeVal.textContent = cNow;
      this.el.intelVal.textContent = iNow;
      if (this._prevC != null) {
        const dc = cNow - this._prevC, di = iNow - this._prevI;
        if (dc >= 6) this._pulseEl(this.el.computeVal.closest('.res-chip'), 'compute', 'gain');
        else if (dc <= -6) this._pulseEl(this.el.computeVal.closest('.res-chip'), 'compute', 'spend');
        if (di >= 5) this._pulseEl(this.el.intelVal.closest('.res-chip'), 'intel', 'gain');
        else if (di <= -5) this._pulseEl(this.el.intelVal.closest('.res-chip'), 'intel', 'spend');
      }
      this._prevC = cNow; this._prevI = iNow;
      if (this._prevIntegrity != null && s.integrity < this._prevIntegrity - 0.01) this._pulseEl(this.el.integrityVal.closest('.integrity-chip'), 'integrity', 'hit');
      this._prevIntegrity = s.integrity;
      const ip = pct(s.integrity, s.maxIntegrity);
      this.el.integrityVal.textContent = Math.round(s.integrity) + '%';
      this.el.integrityFill.style.width = ip + '%';
      this.el.integrityFill.classList.toggle('warn', ip <= 55 && ip > 28); this.el.integrityFill.classList.toggle('danger', ip <= 28);
      if (this.el.dangerVignette) this.el.dangerVignette.classList.toggle('on', ip <= 30 && s.phase !== 'won');
      const iChip = this.el.integrityVal.closest('.integrity-chip'); if (iChip) iChip.classList.toggle('critical', ip <= 30 && s.phase !== 'won');
      const totalWaves = s.mapDef.waves.length;
      if (s.phase === 'prep') {
        $('#waveChip').classList.add('prep');
        this.el.waveText.textContent = '第 ' + (s.waveIndex + 1) + ' / ' + totalWaves + ' 波';
        const nextWave = s.mapDef.waves[s.waveIndex];
        this.el.waveSub.textContent = nextWave ? '准备阶段 · ' + nextWave.title : '';
        this.el.waveProgress.style.width = Math.max(0, Math.min(100, (1 - s.prepTime / Math.max(0.01, s.prepMax)) * 100)) + '%';
        this.el.waveStartBtn.classList.remove('hidden');
        this.el.waveStartBtn.textContent = '开始下一波 ' + Math.ceil(Math.max(0, s.prepTime)) + 's';
      } else {
        $('#waveChip').classList.remove('prep');
        const wave = s.phase === 'wave' ? s.wave : (s.mapDef.waves[Math.min(totalWaves - 1, s.waveIndex)] || s.wave);
        this.el.waveText.textContent = '第 ' + (Math.min(totalWaves, (s.waveIndex + 1))) + ' / ' + totalWaves + ' 波';
        this.el.waveSub.textContent = wave ? wave.title + ' · 剩余 ' + Array.from(s.enemies.values()).filter((e) => !e.dead).length : '';
        let prog = s.phase === 'won' ? 100 : 0;
        if (s.phase === 'wave' && s.waveSpawns && s.waveSpawns.length) { const done = s.waveSpawns.reduce((a, sp) => a + Math.min(sp.group.count, sp.spawned), 0); const tot = s.waveSpawns.reduce((a, sp) => a + sp.group.count, 0); prog = tot ? done / tot * 100 : 0; }
        this.el.waveProgress.style.width = prog + '%';
        this.el.waveStartBtn.classList.add('hidden');
        if (s.phase === 'wave' && wave) this.el.waveSub.textContent = wave.title + ' · 场上 ' + Array.from(s.enemies.values()).filter((e) => !e.dead).length;
        if (s.phase === 'won') this.el.waveSub.textContent = '全部波次清除';
        if (s.phase === 'lost') this.el.waveSub.textContent = '中枢失守';
      }
      this.el.speedVal.textContent = s.speed + '×';
      this.el.pauseBtn.innerHTML = I(s.paused ? 'play' : 'pause');
      this.el.pauseBtn.classList.toggle('active', !!s.paused);
      this.updateCards(engine, app);
      this.updateForecast(engine);
      this.updateBossHud(engine);
      this.updateSelection(engine, app);
      this.updateLogs(engine);
      this.updateRouteTags(engine, app);
      this.updateHoverTag(app);
      if (this.el.toasts && this.el.toasts.childElementCount) this.layoutToasts();
    }

    _pulseEl(el, key, cls) {
      if (!el) return;
      if (!this._pulseTimers) this._pulseTimers = {};
      clearTimeout(this._pulseTimers[key]);
      el.classList.remove('gain', 'spend', 'hit'); void el.offsetWidth; el.classList.add(cls);
      this._pulseTimers[key] = setTimeout(() => { el.classList.remove('gain', 'spend', 'hit'); }, 560);
    }

    waveForUI(engine) {
      const s = engine.state;
      if (s.phase === 'prep') return s.mapDef.waves[s.waveIndex];
      if (s.phase === 'wave') return s.wave || s.mapDef.waves[s.waveIndex];
      return s.wave || s.mapDef.waves[Math.min(s.mapDef.waves.length - 1, s.waveIndex)];
    }

    updateForecast(engine) {
      const s = engine.state, wave = this.waveForUI(engine); if (!wave) return;
      const waveIdx = wave.index || (s.waveIndex + 1);
      const key = s.mapId + ':' + waveIdx + ':' + wave.title + ':' + (s.isDemo ? 'd' : s.phase);
      if (key === this.forecastKey) return; this.forecastKey = key;
      const forecast = C.buildForecast(wave); const total = C.getWaveTotal(wave);
      this.el.forecastTag.textContent = 'WAVE ' + String(waveIdx).padStart(2, '0');
      const order = ['A', 'B', 'C'].filter((id) => s.mapDef.entrances[id]);
      let html = `<div class="forecast-wave-title"><span class="widx">W${String(waveIdx).padStart(2, '0')}</span><span>${esc(wave.title)}</span>${wave.boss ? '<span class="badge boss">BOSS 波</span>' : ''}${wave.floodPeak ? '<span class="badge peak">三线洪峰</span>' : ''}</div>`;
      html += `<div class="forecast-total"><span>预计来袭 ${total} 个目标</span><span>入口 → 出口</span></div>`;
      for (const eid of order) {
        const fe = forecast[eid]; if (!fe) continue;
        const color = C.ENTRY_CSS[eid];
        let chips = '';
        const typeOrder = C.ENEMY_ORDER.concat(C.BOSS_ORDER).filter((t) => fe.types[t]);
        for (const t of typeOrder) {
          const def = C.ENEMY_TYPES[t]; if (!def) continue;
          chips += `<span class="threat-chip ${def.boss ? 'boss-chip' : ''}" title="${esc(def.name)}：${esc(def.desc)}">${I(def.icon)}${esc(def.name)}<span class="cnt">×${fe.types[t]}</span></span>`;
        }
        html += `<div class="forecast-entry"><div class="fe-entry"><span class="fe-badge" style="background:${color}">${eid}</span><span class="fe-name" title="${esc(s.mapDef.entrances[eid])}">${esc(s.mapDef.entrances[eid])}</span></div><div class="fe-threats">${chips}</div></div>`;
      }
      html += `<div class="forecast-note"><strong>${esc(wave.title)}：</strong>${esc(wave.note)}</div>`;
      this.el.forecastBody.innerHTML = html;
    }

    updateBossHud(engine) {
      const s = engine.state, boss = engine.getActiveBoss();
      const appEl = document.getElementById('app');
      if (!boss) { if (appEl) appEl.classList.remove('has-boss'); if (this.el.bossHud.style.display !== 'none') { this.el.bossHud.classList.add('hidden'); this.bossSig = ''; } return; }
      this.el.bossHud.classList.remove('hidden');
      if (appEl) appEl.classList.add('has-boss');
      const def = boss.def; const phases = def.phases || []; const phase = boss.bossPhase || 0;
      const tg = s.telegraphs.find((t) => t.bossId === boss.id);
      const sig = boss.id + ':' + phase + ':' + (tg ? tg.id : '') + ':' + phases.length;
      if (sig !== this.bossSig) {
        this.bossSig = sig;
        const thresholds = boss.kind === 'boss_zheying' ? [0.75, 0.4] : [0.6];
        const marks = thresholds.map((th) => `<div class="bh-threshold" style="left:${th * 100}%"></div>`).join('');
        this.el.bossHud.innerHTML = `<div class="bh-top"><div class="bh-avatar">${I(def.icon)}</div><div class="bh-info">
          <div class="bh-name-row"><div class="bh-name">${esc(def.name)}<span class="en">${esc(def.en)}</span></div><div class="bh-phase-label">PHASE ${String(phase + 1).padStart(2, '0')} / ${String(phases.length).padStart(2, '0')} · ${esc(phases[phase] || '')}</div></div>
          <div class="bh-hp"><div class="bh-hp-fill" id="bossHpFill"></div>${marks}</div>
          <div class="bh-phases">${phases.map((p, i) => `<span class="bh-phase ${i === phase ? 'active' : (i < phase ? 'done' : '')}">${i + 1} · ${esc(p)}</span>`).join('')}<span class="bh-note" id="bossNote">${tg ? '⚠ ' + esc(tg.label) + ' 预警中' : '威胁等级：极危'}</span></div>
        </div></div>`;
      }
      const fill = $('#bossHpFill', this.el.bossHud); if (fill) fill.style.width = Math.max(0, boss.hp / boss.maxHp * 100) + '%';
      const note = $('#bossNote', this.el.bossHud); if (note) note.textContent = tg ? '⚠ ' + tg.label + ' 预警中' : (engine.isEnemyHidden(boss) ? '潜伏中 · 需要检测' : '威胁等级：极危');
    }

    updateLogs(engine) {
      const logs = engine.state.logs;
      if (!logs || !logs.length) return;
      // if logSeq went backwards (reset), clear
      if (logs[0].seq > this.logSeq + 1) { this.el.logBody.innerHTML = ''; this.logSeq = 0; }
      let added = false;
      for (const l of logs) {
        if (l.seq <= this.logSeq) continue;
        this.logSeq = l.seq; added = true;
        const div = document.createElement('div'); div.className = 'log-line ' + (l.level || 'info');
        div.innerHTML = `<span class="lt">[${fmtTime(l.t)}]</span><span class="lm">${esc(l.text)}</span>`;
        this.el.logBody.appendChild(div);
      }
      if (added) {
        while (this.el.logBody.children.length > 7) this.el.logBody.removeChild(this.el.logBody.firstElementChild);
        this.el.logBody.scrollTop = this.el.logBody.scrollHeight;
      }
    }

    /* -------- selection -------- */
    updateSelection(engine, app) {
      const s = engine.state, sel = app.selection;
      if (!sel) { this.branchChoice = null; }
      let sig = sel ? sel.kind + ':' + (sel.id || sel.key) : 'none';
      let html = '', title = '目标档案', tag = 'INSPECTOR';
      if (sel && sel.kind === 'tower') {
        const t = s.towers.get(sel.id);
        if (!t || !t.alive) { app.clearSelection(); return; }
        if (this.branchChoice && this.branchChoice !== t.id) this.branchChoice = null;
        const st = engine.getTowerStats(t); const def = C.TOWER_TYPES[t.type]; const enc = engine.isTowerEncrypted(t);
        const skill = def.skill ? engine.getTowerSkillInfo(t) : null;
        sig += [t.level, t.branch, Math.round(t.hp / t.maxHp * 24), Math.round(t.shield / 10), enc, skill ? Math.ceil(skill.remaining * 5) : 0, Math.floor(s.resources.compute / 5), s.resources.intel, this.branchChoice || '', Math.floor((t.damageDealt || 0) / 25), Math.floor((t.healDone || 0) / 25)].join(':');
        if (sig !== this.selSig) {
          this.selSig = sig; title = '设备详情'; tag = 'TOWER // ' + def.en;
          html = this.towerPanelHTML(engine, t, st, def, enc, skill);
        } else return;
      } else if (sel && sel.kind === 'enemy') {
        const e = s.enemies.get(sel.id);
        if (!e || e.dead) { app.clearSelection(); return; }
        sig += [Math.round(e.hp / e.maxHp * 20), Math.round(e.shield), engine.isEnemyHidden(e), e.bossPhase || 0, e.trapUntil > s.simTime, !!e.blockedBy, e.mode, Math.ceil((e.trapUntil || 0) - s.simTime)].join(':');
        if (sig !== this.selSig) { this.selSig = sig; title = e.boss ? 'Boss 档案' : '威胁档案'; tag = e.boss ? 'BOSS PROFILE' : 'THREAT PROFILE'; html = this.enemyPanelHTML(engine, e); } else return;
      } else if (sel && sel.kind === 'cell') {
        const c = s.cells.get(sel.key);
        if (!c) { app.clearSelection(); return; }
        const cdn = engine.getNodeCooldown(c.key); const tw = engine.towerAt(c.key); const iso = engine.isolatorAt(c.key); const pIso = engine.isNodePlayerIsolated(c.key); const bIso = engine.isNodeBossBlocked(c.key);
        sig += [Math.ceil(cdn * 2), pIso, bIso, tw ? tw.id + tw.level : '', iso ? iso.id + Math.ceil(iso.hp) : ''].join(':');
        if (sig !== this.selSig) { this.selSig = sig; title = '地块扫描'; tag = 'TERRAIN // ' + c.type.toUpperCase(); html = this.cellPanelHTML(engine, c, { cdn, tw, iso, pIso, bIso }); } else return;
      } else if (sel && sel.kind === 'isolator') {
        const iso = s.isolators.get(sel.id);
        if (!iso || !iso.alive) { app.clearSelection(); return; }
        sig += [Math.ceil(iso.hp / 5), Math.ceil((iso.expiresAt - s.simTime) * 2)].join(':');
        if (sig !== this.selSig) { this.selSig = sig; title = '应急设备'; tag = 'DEVICE // ISOLATOR'; html = this.isolatorPanelHTML(engine, iso); } else return;
      } else {
        sig = 'none:' + s.waveIndex + ':' + s.phase + ':' + Math.floor(s.resources.compute / 20);
        if (sig === this.selSig) return; this.selSig = sig; html = this.defaultPanelHTML(engine);
      }
      this.el.selectionTitle.innerHTML = '<span class="bar"></span>' + esc(title);
      this.el.selectionTag.textContent = tag;
      this.el.selectionBody.innerHTML = html;
    }

    towerPanelHTML(engine, t, st, def, enc, skill) {
      const s = engine.state; const lv = t.level; const refund = Math.floor(t.spentC * 0.6);
      const branchDef = t.branch && def.branches ? def.branches.find((b) => b.id === t.branch) : null;
      let status = '';
      if (enc) status += `<span class="badge red">${I('lock')}已加密</span>`;
      if (t.shield > 0.5 && t.shieldUntil > s.simTime) status += `<span class="badge cyan">${I('shield')}护盾 ${Math.round(t.shield)} / ${Math.ceil(t.shieldUntil - s.simTime)}s</span>`;
      if (t.type === 'firewall' && t.cellType === 'lane') status += `<span class="badge gold">${I('block')}阻挡 ${t.blockedIds.size} 个目标</span>`;
      if (t.cellType === 'node') status += `<span class="badge gold">${I('cooldown')}节点隔离中</span>`;
      if (t.type === 'honeypot') status += `<span class="badge green">${I('eye')}不会被加密</span>`;
      const stats = [];
      stats.push(['生命', Math.ceil(t.hp) + ' / ' + t.maxHp]);
      if (t.type === 'firewall') { stats.push(['阻挡容量', st.cap + ' 单位']); stats.push(['单发伤害', st.atk]); stats.push(['攻击间隔', st.rate.toFixed(2) + 's']); stats.push([t.cellType === 'node' ? '相邻拦截' : '攻击方式', t.cellType === 'node' ? '相邻链路' : '还击被阻拦者']); }
      else if (t.type === 'honeypot') { stats.push(['诱敌半径', st.lureRadius.toFixed(1) + ' 格']); stats.push(['诱捕时长', st.trapDuration.toFixed(1) + 's']); stats.push(['诱捕冷却', st.trapCooldown.toFixed(0) + 's']); stats.push(['被诱捕增伤', st.vulnerable ? '+' + Math.round(st.vulnerable * 100) + '%' : '—']); }
      else if (t.type === 'gateway') { stats.push(['作用', '隔离节点']); stats.push(['攻击', '无']); stats.push(['再隔离冷却', (C.NODE_COOLDOWN) + 's']); stats.push(['情报产出', '守点期间持续获得']); }
      else if (t.type === 'interceptor') { stats.push(['射程', st.range.toFixed(1) + ' 格']); stats.push(['射界', '±' + st.cone + '°']); stats.push(['单发伤害', st.atk]); stats.push(['射击间隔', st.rate.toFixed(2) + 's']); stats.push(['贯穿目标', st.pierce || '—']); stats.push(['压制减速', st.slow ? Math.round(st.slow * 100) + '% / ' + st.slowDur + 's' : '—']); }
      else if (t.type === 'sandbox') { stats.push(['检测/脉冲半径', st.range.toFixed(2) + ' 格']); stats.push(['脉冲伤害', st.atk]); stats.push(['脉冲间隔', st.rate.toFixed(2) + 's']); stats.push(['作用对象', '地面 · 含伪装']); }
      else if (t.type === 'repair') { stats.push(['治疗半径', st.range.toFixed(2) + ' 格']); stats.push(['治疗速率', st.heal + ' 生命/秒']); stats.push(['技能范围', st.skillRange.toFixed(1) + ' 格']); stats.push(['护盾比例', Math.round(st.shieldRatio * 100) + '% / ' + st.shieldDur + 's']); }
      let custom = '';
      if (t.type === 'interceptor') {
        const facingDeg = Math.round(t.facing * 180 / Math.PI);
        custom += `<div class="sel-tip-line">${I('hint')}<span>朝向 ${facingDeg}° · 青色扇形为实际攻击区域，可用 Q / E 在部署确认前调整。</span></div>`;
      }
      let action = '';
      if (lv < 2) {
        const costStr = (def.upgradeC || 0) + ' 算力' + (def.branchIntel ? ' + ' + def.branchIntel + ' 情报' : '');
        action += `<div class="action-row"><button class="btn primary" data-action="upgrade" data-id="${t.id}">${I('upgrade')}${def.branches ? '升级 2 级 · 选择分支' : '升级至 2 级'} <span class="mono" style="font-weight:400;opacity:.85">${costStr}</span></button></div>`;
        if (this.branchChoice === t.id && def.branches) {
          action += `<div class="branch-box"><div class="branch-title"><span>选择互斥升级分支</span><span class="mono" style="font-weight:400;color:var(--muted)">需 ${def.upgradeC} 算力 + ${def.branchIntel} 情报</span></div>`;
          for (const b of def.branches) {
            action += `<div class="branch-card"><div class="bc-name"><span>${esc(b.name)}</span><span class="badge gold">${esc(b.tag)}</span></div><div class="bc-desc">${esc(b.desc)}</div><button class="btn secondary small" data-action="choose-branch" data-id="${t.id}" data-branch="${b.id}">${I('check')}选择「${esc(b.name)}」</button></div>`;
          }
          action += `<div class="action-row"><button class="btn ghost small" data-action="cancel-branch">取消</button></div></div>`;
        }
      } else {
        action += `<div class="sel-tip-line">${I('check')}<span>已达到最高等级 2 级${branchDef ? '，当前分支：<b>' + esc(branchDef.name) + '</b>' : ''}。</span></div>`;
      }
      let skillHTML = '';
      if (skill) {
        const canUse = !skill.encrypted && skill.remaining <= 0.001;
        skillHTML = `<div class="sel-section"><div class="skill-box"><div class="sk-ico">${I(def.skill.icon || 'skill')}</div><div class="skill-info"><div class="skill-name">${esc(skill.name)} <span class="badge cyan">主动技能</span></div><div class="skill-desc">${esc(skill.desc)}</div></div></div><div class="action-row"><button class="btn ${canUse ? 'secondary' : 'ghost'} ${canUse ? '' : 'dimmed'}" data-action="use-skill" data-id="${t.id}">${I('skill')}${skill.encrypted ? '加密中，无法释放' : (skill.remaining > 0.001 ? '冷却中 ' + skill.remaining.toFixed(1) + 's' : '释放「' + esc(skill.name) + '」')}</button></div></div>`;
      }
      const perf = t.type === 'repair' ? (t.healDone > 0.5 ? ' · 累计治疗 ' + Math.round(t.healDone) : '') : (t.type !== 'gateway' && t.damageDealt > 0.5 ? ' · 累计输出 ' + Math.round(t.damageDealt) : '');
      return `<div class="sel-head"><div class="sel-avatar" style="--accent:${def.accent}">${I(def.icon)}</div><div class="sel-head-info"><div class="sel-name">${esc(def.name)}<span class="badge gold">Lv.${lv}${branchDef ? ' · ' + esc(branchDef.name) : ''}</span><span class="badge cyan">${esc(def.role)}</span></div><div class="sel-role">${esc(def.en)} · 部署于${esc(t.cellType === 'node' ? '交换节点' : (t.cellType === 'platform' ? '设备平台' : '链路'))}${t.type === 'repair' ? '' : ' · 击杀 ' + (t.kills || 0)}${perf}</div></div></div>
        <div class="status-row">${status}</div>
        <div class="hp-row"><div class="hp-bar-wrap"><div class="hp-bar-fill" style="width:${pct(t.hp, t.maxHp)}%"></div></div><span class="hp-val">${Math.ceil(t.hp)} / ${t.maxHp} HP</span></div>
        <p class="sel-desc">${esc(def.desc)}</p>
        <div class="stat-grid">${stats.map((x) => `<div class="stat-cell"><span>${esc(x[0])}</span><b>${esc(x[1])}</b></div>`).join('')}</div>
        ${custom}
        ${branchDef ? `<div class="sel-tip-line">${I('upgrade')}<span><b>${esc(branchDef.name)}</b>：${esc(branchDef.desc)}</span></div>` : ''}
        <div class="sel-tip-line">${I('hint')}<span>${esc(def.tip)}</span></div>
        ${action}${skillHTML}
        <div class="action-row"><button class="btn danger small" data-action="sell" data-id="${t.id}">${I('sell')}撤下设备 · 返还 ${refund} 算力</button></div>`;
    }

    enemyPanelHTML(engine, e) {
      const s = engine.state, def = e.def; const hidden = engine.isEnemyHidden(e);
      const status = [];
      if (e.boss) status.push(`<span class="badge boss">${I(def.icon)}Boss · 阶段 ${(e.bossPhase || 0) + 1}</span>`);
      if (hidden) status.push(`<span class="badge cyan">${I('eye')}${e.kind === 'boss_zheying' ? '潜伏 · 需要检测' : '伪装中 · 未显形'}</span>`);
      else if (e.kind === 'trojan' || e.kind === 'boss_zheying') status.push(`<span class="badge green">${I('eye')}已显形</span>`);
      if (e.trapUntil > s.simTime) status.push(`<span class="badge gold">${I('trap')}已被诱捕 ${(e.trapUntil - s.simTime).toFixed(1)}s</span>`);
      if (e.blockedBy) status.push(`<span class="badge gold">${I('block')}被防火墙阻挡</span>`);
      if (e.mode === 'lured') status.push(`<span class="badge gold">${I('honeypot')}被蜜罐诱引</span>`);
      if (e.mode === 'assault') status.push(`<span class="badge red">${I('flood')}正在冲击隔离节点</span>`);
      if (e.shield > 0.5) status.push(`<span class="badge cyan">${I('shield')}护盾 ${Math.ceil(e.shield)}</span>`);
      if (e.slowUntil > s.simTime) status.push(`<span class="badge cyan">${I('slow')}减速 ${Math.round((e.slowFactor || 0) * 100)}%</span>`);
      if (!e.flying && e.kind !== 'boss_zheying' && engine.isEnemyOnOld(e, engine.getOldSet())) status.push(`<span class="badge gold">${I('old')}旧协议减速</span>`);
      if (e.kind === 'boss_zheying' && (e.bossPhase || 0) >= 1) status.push(`<span class="badge red">${I('shield')}护甲减伤 ${Math.round((e.armor || 0.35) * 100)}%</span>`);
      const stats = [['生命', Math.ceil(e.hp) + ' / ' + e.maxHp], ['移动速度', e.def.speed.toFixed(2) + ' 格/秒'], ['中枢伤害', def.leak], ['阻挡占用', def.block || 0], ['算力回收', def.bounty], ['情报回收', def.intel || 0]];
      if (e.kind === 'ransomware') { stats.push(['远程伤害', def.ranged.dmg]); stats.push(['攻击间隔', def.ranged.interval + 's']); stats.push(['加密时长', def.ranged.encrypt + 's']); stats.push(['射程', def.ranged.range + ' 格']); }
      if (e.kind === 'flood') { stats.push(['节点重击', def.nodeAttack.dmg]); stats.push(['冲击间隔', def.nodeAttack.interval + 's']); }
      if (e.kind === 'packer') { stats.push(['护盾光环', def.aura.radius + ' 格']); stats.push(['护盾值', def.aura.shield]); }
      let phasesHTML = '';
      if (e.boss && def.phases) {
        phasesHTML = `<div class="cd-section"><div class="cd-section-title">阶段变化</div><div class="enemy-phase-list">${def.phases.map((p, i) => `<div class="enemy-phase ${i === (e.bossPhase || 0) ? 'active' : ''}"><span class="ph-idx">${i + 1}</span><span>${esc(p)}${i === (e.bossPhase || 0) ? ' · 当前阶段' : ''}</span></div>`).join('')}</div></div>`;
      }
      return `<div class="sel-head"><div class="sel-avatar" style="--accent:${e.boss ? '#ff5a6a' : '#ffb14a'}">${I(def.icon)}</div><div class="sel-head-info"><div class="sel-name">${esc(def.name)}<span class="badge ${e.boss ? 'boss' : 'red'}">${esc(def.category)}</span></div><div class="sel-role">${esc(def.en)} · 来自入口 ${e.entry}${e.exitId ? ' → 出口 ' + e.exitId : ''} · ID ${e.id.slice(-4)}</div></div></div>
        <div class="status-row">${status.join('')}</div>
        <div class="hp-row"><div class="hp-bar-wrap"><div class="hp-bar-fill enemy" style="width:${pct(e.hp, e.maxHp)}%"></div></div><span class="hp-val">${Math.ceil(e.hp)} / ${e.maxHp} HP</span></div>
        ${e.shieldMax > 0 ? `<div class="hp-row"><div class="hp-bar-wrap"><div class="hp-bar-fill shield" style="width:${pct(e.shield, e.shieldMax)}%"></div></div><span class="hp-val">护盾 ${Math.ceil(e.shield)} / ${e.shieldMax}</span></div>` : ''}
        <p class="sel-desc">${esc(def.desc)}</p>
        <div class="stat-grid">${stats.map((x) => `<div class="stat-cell"><span>${esc(x[0])}</span><b>${esc(x[1])}</b></div>`).join('')}</div>
        ${phasesHTML}
        <div class="sel-tip-line">${I('radar')}<span><b>应对：</b>${esc(def.tactics)}</span></div>
        <div class="sel-tip-line" style="color:var(--muted);background:rgba(95,231,255,.05);border-left-color:var(--line-strong)">${I('hint')}<span>实际生命随波次与地图难度提升；点击空白处或按 Esc 取消选中。</span></div>`;
    }

    cellPanelHTML(engine, c, info) {
      const names = { lane: '链路', old: '旧链路', node: '交换节点', platform: '设备平台', entrance: '入口', exit: '出口 · 中枢' };
      const icons = { lane: 'lane', old: 'old', node: 'node', platform: 'platform', entrance: 'entrance', exit: 'exit' };
      const terrain = C.TERRAIN_INFO.find((x) => x.id === c.type) || C.TERRAIN_INFO[0];
      const canTowers = C.TOWER_ORDER.filter((id) => { const p = C.TOWER_TYPES[id].placement; return (p === 'lane_node' && (c.type === 'lane' || c.type === 'old' || c.type === 'node')) || (p === 'lane' && (c.type === 'lane' || c.type === 'old')) || (p === 'node' && c.type === 'node') || (p === 'platform' && c.type === 'platform'); });
      let badge = `<span class="badge cyan">${esc(names[c.type] || c.type)}</span>`;
      if (c.type === 'node') {
        if (info.pIso) badge += `<span class="badge gold">${I('lock')}已隔离 · 不可通行</span>`;
        else if (info.bIso) badge += `<span class="badge red">${I('lock')}Boss 封锁</span>`;
        else if (info.cdn > 0.01) badge += `<span class="badge red">${I('cooldown')}再隔离冷却 ${info.cdn.toFixed(1)}s</span>`;
        else badge += `<span class="badge green">直通</span>`;
      }
      if (c.type === 'old') badge += `<span class="badge gold">${I('slow')}旧协议 · 减速 + 显形</span>`;
      let extra = '';
      if (c.type === 'node') {
        const dev = engine.getNodeDevice(c.key);
        extra += `<div class="sel-tip-line">${I('node')}<span><b>${esc(c.nodeName || '交换节点')}</b>：${info.pIso ? '已由' + (dev && dev.kind === 'tower' ? '「' + C.TOWER_TYPES[dev.tower.type].name + '」' : '应急隔离器') + '隔离，所有入口路线已重新收敛。' : (info.bIso ? '该节点正被 Boss 技能封锁，暂时无法通行。' : '当前直通，可作为隔离改道的支点。')}</span></div>`;
        if (info.cdn > 0.01) extra += `<div class="sel-tip-line" style="color:var(--amber)">${I('cooldown')}<span>节点恢复直通后的再隔离冷却中，剩余 ${info.cdn.toFixed(1)} 秒；冷却结束后才能再次部署隔离设备。</span></div>`;
        extra += `<div class="sel-tip-line" style="color:var(--muted);background:rgba(95,231,255,.05);border-left-color:var(--line-strong)">${I('hint')}<span>可部署：${canTowers.map((id) => C.TOWER_TYPES[id].name).join(' / ') || '无'}；也可投放应急隔离器。隔离前会预览改道路线，若会封死入口或地面敌人则操作被拒绝且不消耗资源。</span></div>`;
      } else {
        extra += `<div class="sel-tip-line">${I('hint')}<span>${esc(terrain.desc)}</span></div>`;
        if (canTowers.length) extra += `<div class="sel-tip-line" style="color:var(--muted);background:rgba(95,231,255,.05);border-left-color:var(--line-strong)">${I('compute')}<span>可部署：${canTowers.map((id) => C.TOWER_TYPES[id].name).join(' / ')}</span></div>`;
        else extra += `<div class="sel-tip-line" style="color:var(--muted);background:rgba(95,231,255,.05);border-left-color:var(--line-strong)">${I('cancel')}<span>该地块不能部署设备。</span></div>`;
      }
      const idInfo = c.type === 'entrance' ? ('入口 ' + c.id + ' · ' + (engine.state.mapDef.entrances[c.id] || '')) : (c.type === 'exit' ? ('出口 ' + c.id + ' · ' + (engine.state.mapDef.exits[c.id] || '')) : ('坐标 [' + c.x + ', ' + c.z + ']'));
      return `<div class="sel-head"><div class="sel-avatar" style="--accent:${c.type === 'old' ? '#ffb14a' : '#5fe7ff'}">${I(icons[c.type] || 'lane')}</div><div class="sel-head-info"><div class="sel-name">${esc(c.type === 'node' ? (c.nodeName || '交换节点') : names[c.type])}<span class="badge cyan">${esc(idInfo)}</span></div><div class="sel-role">${esc(terrain.name)} · ${esc(c.key)}</div></div></div>
        <div class="status-row">${badge}</div>
        ${extra}`;
    }

    isolatorPanelHTML(engine, iso) {
      const remaining = Math.max(0, iso.expiresAt - engine.state.simTime);
      const c = engine.state.cells.get(iso.key);
      return `<div class="sel-head"><div class="sel-avatar" style="--accent:#ffb14a">${I('isolator')}</div><div class="sel-head-info"><div class="sel-name">应急隔离器<span class="badge gold">临时隔离</span></div><div class="sel-role">部署于 ${esc(c && c.nodeName || '交换节点')} · 剩余 ${remaining.toFixed(1)}s</div></div></div>
        <div class="sel-desc">${esc(C.ITEM_TYPES.emergency_isolator.desc)}</div>
        <div class="hp-row"><div class="hp-bar-wrap"><div class="hp-bar-fill" style="width:${pct(iso.hp, iso.maxHp)}%"></div></div><span class="hp-val">${Math.ceil(iso.hp)} / ${iso.maxHp} 耐久</span></div>
        <div class="hp-row"><div class="hp-bar-wrap"><div class="hp-bar-fill shield" style="width:${pct(remaining, C.ITEM_TYPES.emergency_isolator.duration)}%"></div></div><span class="hp-val">有效期 ${remaining.toFixed(1)}s</span></div>
        <div class="sel-tip-line">${I('hint')}<span>${esc(C.ITEM_TYPES.emergency_isolator.tip)}</span></div>`;
    }

    defaultPanelHTML(engine) {
      const s = engine.state, map = s.mapDef;
      const wave = this.waveForUI(engine);
      return `<div class="sel-default">
        <div class="sel-empty-head">${I('cursor')}<span>点击设备、敌人或地块查看详情</span></div>
        <div class="sel-tip"><span class="bullet"></span><span><b>拖放部署：</b>从底部部署阵列把设备卡片拖到符合地形的位置，松开后可预览范围、朝向与改道结果，再确认部署。</span></div>
        <div class="sel-tip"><span class="bullet"></span><span><b>改道预览：</b>把网闸 / 防火墙拖到交换节点，或投放应急隔离器、协议降级时，路线会以高亮预览标出变化；若会封死入口或地面敌人，操作会被拒绝并指出位置。</span></div>
        <div class="sel-tip"><span class="bullet"></span><span><b>节点攻防：</b>节点隔离后会被洪泛团与 Boss 攻击；修复进程可治疗节点上的塔，冗余切换可解除加密并给予护盾。</span></div>
        <div class="sel-tip"><span class="bullet"></span><span><b>视角：</b>中键拖动环绕，Shift + 中键平移，滚轮缩放，<kbd>R</kbd> 回到默认视角。</span></div>
        ${wave ? `<div class="sel-tip" style="margin-top:.15rem"><span class="bullet" style="background:var(--amber)"></span><span><b>当前预报：</b>${esc(wave.title)} — ${esc(wave.note)}</span></div>` : ''}
      </div>`;
    }

    handleUpgradeClick(id) {
      const t = this.app.engine && this.app.engine.state.towers.get(id); if (!t) return;
      const def = C.TOWER_TYPES[t.type];
      if (t.level >= 2) return;
      if (def.branches && def.branches.length) {
        this.branchChoice = id; this.selSig = ''; this.app.audio.play('uiClick'); return;
      }
      const constData = this.app.upgradeTower(id, null);
    }

    /* -------- confirm bar / hint / hover -------- */
    showConfirmBar(cfg) {
      // cfg: {icon, title, desc, confirmLabel, cancelLabel, costHtml, rotate, valid, extraClass, disabled}
      this.el.battle.classList.add('has-confirm');
      const appEl = document.getElementById('app'); if (appEl) appEl.classList.add('has-confirm');
      this.el.confirmBar.classList.remove('hidden', 'confirm-error');
      this.el.confirmBar.innerHTML = `<div class="cb-icon">${I(cfg.icon || 'hint')}</div><div class="cb-text"><div class="cb-title">${cfg.title || '确认部署'}</div><div class="cb-desc">${cfg.desc || ''}</div></div><div class="cb-actions">${cfg.rotate ? `<button class="btn ghost small" data-action="rotate-left" title="向左旋转 (Q)">⟲ Q</button><button class="btn ghost small" data-action="rotate-right" title="向右旋转 (E)">E ⟳</button>` : ''}<button class="btn ghost" data-action="confirm-cancel">${esc(cfg.cancelLabel || '取消')} <span class="mono" style="opacity:.65">Esc</span></button><button class="btn primary ${cfg.valid === false ? 'dimmed' : ''}" data-action="confirm-ok" data-cb-ok>${I('check')}${esc(cfg.confirmLabel || '确认')} <span class="mono" style="opacity:.7">Enter</span></button></div></div>`;
    }
    hideConfirmBar() { this.el.confirmBar.classList.add('hidden'); this.el.confirmBar.innerHTML = ''; this.el.battle.classList.remove('has-confirm'); const appEl = document.getElementById('app'); if (appEl) appEl.classList.remove('has-confirm'); }
    setConfirmDesc(html) { const d = this.el.confirmBar.querySelector('.cb-desc'); if (d) d.innerHTML = html; }
    showHint(text, reject) {
      if (this._hintText === text && this._hintReject === !!reject && !this.el.hintBar.classList.contains('hidden')) return;
      this._hintText = text; this._hintReject = !!reject;
      this.el.hintBar.classList.remove('hidden'); this.el.hintBar.classList.toggle('reject', !!reject);
      this.el.hintBar.innerHTML = `${I(reject ? 'alert' : 'hint')}<span>${text}</span>`;
      if (this.el.toasts && this.el.toasts.childElementCount) this.layoutToasts();
    }
    hideHint() {
      if (this.el.hintBar.classList.contains('hidden')) return;
      this.el.hintBar.classList.add('hidden'); this._hintText = null; this._hintReject = null;
      if (this.el.toasts && this.el.toasts.childElementCount) this.layoutToasts();
    }
    updateHoverTag(app) {
      if (!app.hover || app.mode !== 'battle' || app.uiModalOpen || app.drag || app.stickyPlacement || app.itemMode || app.pending) { if (!this.el.hoverTag.classList.contains('hidden')) this.el.hoverTag.classList.add('hidden'); return; }
      const s = app.engine.state, h = app.hover;
      let text = '';
      if (h.kind === 'cell') { const c = s.cells.get(h.key); if (!c) return; if (c.type === 'node') text = (c.nodeName || '交换节点') + ' · ' + (app.engine.isNodePlayerIsolated(c.key) ? '已隔离' : (app.engine.getNodeCooldown(c.key) > 0.01 ? '再隔离冷却 ' + app.engine.getNodeCooldown(c.key).toFixed(1) + 's' : '直通')); else if (c.type === 'platform') text = '设备平台'; else if (c.type === 'old') text = '旧链路'; else if (c.type === 'entrance') text = '入口 ' + c.id + ' · ' + s.mapDef.entrances[c.id]; else if (c.type === 'exit') text = '出口 ' + c.id + ' · ' + s.mapDef.exits[c.id]; else text = '链路'; }
      else if (h.kind === 'tower') { const t = s.towers.get(h.id); if (t) text = C.TOWER_TYPES[t.type].name + ' Lv.' + t.level; }
      else if (h.kind === 'enemy') { const e = s.enemies.get(h.id); if (e) text = e.def.name + ' · ' + Math.ceil(e.hp) + ' HP'; }
      if (!text) { this.el.hoverTag.classList.add('hidden'); return; }
      if (this.el.hoverTag.textContent !== text) this.el.hoverTag.textContent = text;
      this.el.hoverTag.classList.remove('hidden');
      this.el.hoverTag.style.left = (app.pointer.x + 6) + 'px'; this.el.hoverTag.style.top = (app.pointer.y + 4) + 'px';
    }

    setSystemBanner(kicker, title, variant) {
      const b = this.el.banner; b.className = 'system-banner ' + (variant || ''); b.innerHTML = `<div class="sb-kicker">${esc(kicker)}</div><div class="sb-title">${esc(title)}</div>`; b.classList.remove('hidden');
      clearTimeout(this._bannerTimer);
    }
    showSystemBanner(kicker, title, variant) {
      this.setSystemBanner(kicker, title, variant);
      const b = this.el.banner;
      this._bannerTimer = setTimeout(() => { b.classList.add('hidden'); }, 2600);
    }

    clearThreatIntro() {
      this.threatQueue = []; this._threatShowing = false; clearTimeout(this._threatTimer);
      if (this.el && this.el.threatIntro) { this.el.threatIntro.classList.add('hidden'); this.el.threatIntro.classList.remove('show'); this.el.threatIntro.innerHTML = ''; }
    }
    showThreatIntro(def) {
      if (!def || !this.el.threatIntro) return;
      if (!this.threatQueue) this.threatQueue = [];
      this.threatQueue.push(def);
      if (this._threatShowing) return;
      this._showNextThreat();
    }
    _showNextThreat() {
      const def = this.threatQueue && this.threatQueue.shift();
      const el = this.el.threatIntro;
      if (!def || !el) { this._threatShowing = false; if (el) { el.classList.add('hidden'); el.classList.remove('show'); } return; }
      this._threatShowing = true;
      el.innerHTML = `<div class="ti-ico">${I(def.icon || 'alert')}</div><div class="ti-body"><div class="ti-kicker">新威胁接触 // NEW THREAT · ${esc(def.category || '')}</div><div class="ti-name">${esc(def.name)}<span>${esc(def.en || '')}</span></div><div class="ti-desc">${esc(def.desc || '')}</div></div>`;
      el.classList.remove('hidden', 'show'); void el.offsetWidth; el.classList.add('show');
      clearTimeout(this._threatTimer);
      this._threatTimer = setTimeout(() => {
        el.classList.add('hidden'); el.classList.remove('show'); this._threatShowing = false;
        setTimeout(() => { if (!this._threatShowing) this._showNextThreat(); }, 260);
      }, 4600);
    }

    toast(text, kind, duration) {
      kind = kind || 'info';
      const t = document.createElement('div'); t.className = 'toast ' + kind;
      const icon = kind === 'error' ? 'alert' : (kind === 'warn' ? 'alert' : (kind === 'good' ? 'check' : 'radar'));
      t.innerHTML = `${I(icon)}<span>${esc(text)}</span>`; this.el.toasts.appendChild(t);
      while (this.el.toasts.children.length > 4) this.el.toasts.removeChild(this.el.toasts.firstElementChild);
      this.layoutToasts();
      // 演示/导出中按模拟时间收起飘字，保证逐帧画面只由模拟时刻决定
      if (this.app && this.app.engine && (this.app.mode === 'demo' || this.app.mode === 'export')) {
        if (!this._demoToasts) this._demoToasts = [];
        this._demoToasts.push({ el: t, expireAt: this.app.engine.state.simTime + (duration || 3200) / 1000 });
      } else {
        setTimeout(() => { t.classList.add('fade'); setTimeout(() => { if (t.parentNode) t.parentNode.removeChild(t); }, 320); }, duration || 3200);
      }
    }

    pruneDemoToasts(simNow) {
      const arr = this._demoToasts; if (!arr || !arr.length) return;
      const live = this.app && this.app.mode === 'demo';
      for (let i = arr.length - 1; i >= 0; i--) {
        const d = arr[i], rem = d.expireAt - simNow;
        if (rem <= 0) { if (d.el.parentNode) d.el.parentNode.removeChild(d.el); arr.splice(i, 1); }
        else if (live && rem < 0.35) d.el.classList.add('fade');
      }
    }

    /* 让飘字队列始终落在顶部居中信息（Boss 血条 / 演示信息条 / 操作提示条）下方，避免互相遮挡 */
    layoutToasts() {
      const el = this.el; if (!el || !el.toasts) return;
      if (!el.battle || el.battle.classList.contains('hidden')) { el.toasts.style.top = ''; return; }
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      let top = 5.65 * rem;
      const consider = (node) => {
        if (!node || node.classList.contains('hidden')) return;
        const cs = getComputedStyle(node); if (cs.display === 'none' || cs.visibility === 'hidden') return;
        const r = node.getBoundingClientRect(); if (r.height > 0.5) top = Math.max(top, r.bottom + 0.42 * rem);
      };
      consider(el.bossHud); consider(el.demoMeta); consider(el.hintBar);
      el.toasts.style.top = Math.round(top) + 'px';
    }

    /* -------- route tags -------- */
    updateRouteTags(engine, app) {
      const s = engine.state, pr = app.routePreview || null;
      const entriesOrder = s.entrances.map((e) => e.id);
      const tags = [];
      const frac = { A: 0.3, B: 0.58, C: 0.44 };
      const previewSet = {};
      if (pr && pr.changes) {
        for (const ch of pr.changes) {
          if (!ch.path) continue;
          previewSet[ch.entrance] = true;
          tags.push({ id: 'prev-' + ch.entrance, kind: 'preview', entrance: ch.entrance, changed: !!ch.changed, path: ch.path, exitId: ch.exitId, prevExit: ch.prevExit, frac: frac[ch.entrance] || 0.45 });
        }
      }
      if (!app.previewOnlyRoutes) {
        for (const eid of entriesOrder) {
          if (previewSet[eid]) continue;
          const r = s.routes[eid]; if (!r) continue;
          tags.push({ id: 'cur-' + eid, kind: 'current', entrance: eid, path: r.path, exitId: r.exitId, frac: frac[eid] || 0.45 });
        }
      }
      const key = tags.map((t) => t.id + '|' + t.path.join('>') + '|' + t.exitId + '|' + (t.changed ? 1 : 0)).join(';');
      if (key !== this.tagKey) {
        this.tagKey = key;
        this.el.routeTags.innerHTML = tags.map((t) => {
          const col = C.ENTRY_CSS[t.entrance] || '#5fe7ff';
          const exitName = esc(s.mapDef.exits[t.exitId] || t.exitId);
          if (t.kind === 'preview') {
            const flag = t.changed ? (t.prevExit && t.prevExit !== t.exitId ? `改道 ${t.prevExit}→${t.exitId}` : '改道') : '不变';
            return `<div class="route-tag preview ${t.changed ? 'changed' : 'unchanged'}" data-rt="${t.id}" style="border-color:${t.changed ? '#ffd36b' : col}"><span class="rt-letter" style="background:${col}">${t.entrance}</span><span class="rt-exit">${exitName}</span><span class="rt-arrow">→</span><span class="rt-flag" style="background:${t.changed ? '#ffd36b' : 'rgba(130,160,185,.3)'};color:${t.changed ? '#2a1a02' : '#cfe5f5'}">${flag}</span></div>`;
          }
          return `<div class="route-tag current" data-rt="${t.id}" style="border-color:${col}55"><span class="rt-letter" style="background:${col}">${t.entrance}</span><span class="rt-exit">${exitName}</span><span class="rt-arrow">→</span></div>`;
        }).join('');
        this.tagDom = tags.map((t) => ({ tag: t, el: this.el.routeTags.querySelector(`[data-rt="${t.id}"]`) }));
      }
      // update positions (with simple collision avoidance so merged routes stay readable)
      const placed = [];
      for (const td of this.tagDom) {
        if (!td.el) continue;
        const path = td.tag.path; if (!path || !path.length) { td.el.style.display = 'none'; continue; }
        td.el.style.display = '';
        if (!td.w) td.w = td.el.offsetWidth || (td.tag.kind === 'preview' ? 170 : 128);
        if (!td.h) td.h = td.el.offsetHeight || 28;
        const w = td.w, h = td.h, pad = 5;
        const minX = w / 2 + 8, maxX = window.innerWidth - w / 2 - 8;
        const base = td.tag.frac || 0.45;
        const cands = [base, base + 0.14, base - 0.12, base + 0.28, base - 0.24, 0.2, 0.78, 0.9, 0.1, base + 0.42, base - 0.36];
        let chosen = null, fallback = null;
        for (const f of cands) {
          if (f <= 0.02 || f >= 0.98) continue;
          const idx = Math.max(1, Math.min(path.length - 2, Math.floor(path.length * f)));
          const c = s.cells.get(path[idx]); if (!c) continue;
          const p = app.renderer.projectGrid(c.x, c.z, WORLD.Y_LANE + 0.35);
          if (!p.visible) continue;
          const x = Math.max(minX, Math.min(maxX, p.x));
          const y = Math.max(96, Math.min(window.innerHeight - 196, p.y - 14 + (td.tag.entrance === 'B' ? 16 : 0)));
          const box = { x: x, y: y, l: x - w / 2 - pad, r: x + w / 2 + pad, t: y - h / 2 - pad, b: y + h / 2 + pad };
          if (!fallback) fallback = box;
          let hit = false;
          for (const q of placed) { if (!(box.r < q.l || box.l > q.r || box.b < q.t || box.t > q.b)) { hit = true; break; } }
          if (!hit) { chosen = box; break; }
        }
        if (!chosen) chosen = fallback;
        if (!chosen) { td.el.style.display = 'none'; continue; }
        placed.push(chosen);
        td.el.style.left = Math.round(chosen.x) + 'px'; td.el.style.top = Math.round(chosen.y) + 'px';
      }
    }

    /* ============================ MODALS ============================ */
    clearModal() { this.modalType = null; this.el.modal.innerHTML = ''; }
    hideModal() { this.clearModal(); this.hideSystemBanner(); }
    hideSystemBanner() { clearTimeout(this._bannerTimer); this._bannerTimer = null; this.el.banner.classList.add('hidden'); }

    showBriefing(engine, onStart) {
      const map = engine.state.mapDef;
      const boss = map.id === 'map1' ? '万傀' : (map.id === 'map2' ? '蜃楼' : '蛰影');
      const entHtml = Object.keys(map.entrances).map((id) => `<span class="badge" style="border-color:${C.ENTRY_CSS[id]}88;color:${C.ENTRY_CSS[id]};background:${C.ENTRY_CSS[id]}14">${id} · ${esc(map.entrances[id])}</span>`).join('');
      const exitHtml = Object.keys(map.exits).map((id) => `<span class="badge green">${id} · ${esc(map.exits[id])}</span>`).join('');
      this.modalType = 'briefing';
      this.el.modal.innerHTML = `<div class="overlay"><div class="modal briefing-modal">
        <div class="modal-head"><div><div class="modal-kicker">MISSION BRIEFING // 任务简报 · ${esc(map.network)}</div><div class="modal-title">${esc(map.name)} <span style="font-family:var(--font-mono);font-size:.72rem;color:var(--dim);letter-spacing:.06em">${esc(map.en)} · ${map.waves.length} 波</span></div><div class="modal-sub">${esc(map.tagline)}</div></div><button class="btn ghost small modal-close" data-action="briefing-codex">${I('book')}设备手册</button></div>
        <div class="modal-body"><div class="brief-grid">
          <div><div class="brief-story">${esc(map.briefing)}</div>
            <div class="brief-tips">${map.tips.map((t, i) => `<div class="brief-tip"><span class="num">${i + 1}</span><span>${esc(t)}</span></div>`).join('')}</div>
          </div>
          <div class="brief-side">
            <div class="brief-fact"><div class="bf-label">ENTRANCES // 入口</div><div class="bf-value">${entHtml}</div></div>
            <div class="brief-fact"><div class="bf-label">EXITS · CORE // 中枢出口</div><div class="bf-value">${exitHtml}</div></div>
            <div class="brief-fact"><div class="bf-label">FINAL THREAT // 最终威胁</div><div class="bf-value"><span class="badge boss">${I('boss')}Boss · ${esc(boss)}</span><span class="badge cyan">${map.waves.length} 波</span></div></div>
            <div class="brief-fact"><div class="bf-label">CONTROLS // 操作</div><div class="bf-value" style="font-size:.7rem;color:var(--muted);line-height:1.65">拖放设备 → 预览 → 确认；中键环绕，Shift+中键平移，滚轮缩放；Space 暂停，1-6 / Z-X-C 快捷选择。</div></div>
          </div>
        </div></div>
        <div class="modal-foot"><button class="btn ghost" data-action="briefing-codex">${I('book')}先看设备手册</button><button class="btn primary" data-action="briefing-start">${I('play')}开始布防 <span class="mono" style="opacity:.7">Enter</span></button></div>
      </div></div>`;
      this._briefingStart = onStart;
    }
    hideBriefing() { if (this.modalType === 'briefing') this.clearModal(); }

    showPause(engine) {
      const s = engine.state, map = s.mapDef;
      this.modalType = 'pause';
      const vol = Math.round((this.app.audio.muted ? 0 : this.app.audio.volume) * 100);
      this.el.modal.innerHTML = `<div class="overlay"><div class="modal pause-modal">
        <div class="modal-head"><div><div class="modal-kicker">SYSTEM SUSPEND // 系统挂起</div><div class="modal-title">对局已暂停</div><div class="modal-sub">${esc(map.name)} · 第 ${Math.min(map.waves.length, s.waveIndex + 1)} / ${map.waves.length} 波 · ${esc(this.waveForUI(engine) ? this.waveForUI(engine).title : '')}</div></div></div>
        <div class="modal-body"><div class="pause-menu">
          <button class="btn primary" data-action="resume">${I('play')}继续防守 <span class="mono" style="opacity:.65;margin-left:auto">Space</span></button>
          <button class="btn" data-action="pause-restart">${I('reset')}重开本图 <span class="mono" style="opacity:.55;margin-left:auto">从初始局面开始</span></button>
          <button class="btn" data-action="pause-codex">${I('book')}查看图鉴</button>
          <button class="btn danger" data-action="pause-menu">${I('menu')}返回关卡选择</button>
        </div>
        <div class="pause-sound"><button class="icon-btn" data-action="toggle-mute" title="静音 / 取消静音">${I(this.app.audio.muted ? 'mute' : 'volume')}</button><span>音量 // VOLUME</span><input type="range" min="0" max="100" value="${vol}" data-volume="pause" aria-label="音量"><span class="volume-val" data-vol-label>${this.app.audio.muted ? '静音' : vol + '%'}</span></div>
        <div class="codex-footnote" style="margin-top:.65rem">暂停与调速统一作用于整场战斗。重开本图或返回关卡选择后，对局会从初始局面重新开始。</div>
        </div></div></div>`;
      this.setMutedUI(this.app.audio.muted);
    }

    showReport(stats) {
      this.modalType = 'report';
      const win = stats.result === 'won';
      const kills = stats.killsByType || {};
      const killChips = C.ENEMY_ORDER.concat(C.BOSS_ORDER).filter((k) => kills[k]).map((k) => `<span class="report-kill">${I(C.ENEMY_TYPES[k].icon)}${esc(C.ENEMY_TYPES[k].name)} <b>×${kills[k]}</b></span>`).join('');
      const narrative = win
        ? `汐域中枢在全部 ${stats.totalWaves} 波攻击后保持运转，完整度 ${stats.integrity}%。蛰影的入侵流量被逐段切断、重路由并回收；以下是本次防守的事件报告。`
        : `中枢完整度归零，汐域失守。防守持续至第 ${stats.wavesCleared + 1} 波；链路连通、设备生存与资源调度的教训已写入事件报告。`;
      this.el.modal.innerHTML = `<div class="overlay"><div class="modal report-modal">
        <div class="modal-head"><div><div class="modal-kicker">INCIDENT REPORT // 事件报告 · ${esc(stats.network)}</div><div class="modal-title">${esc(stats.mapName)} 防守结算</div></div><span class="badge ${win ? 'green' : 'red'}" style="font-size:.78rem;padding:.35rem .65rem">${win ? 'DEFENSE SUCCESS' : 'DEFENSE FAILED'}</span></div>
        <div class="modal-body">
          <div class="report-header">
            <div class="report-badge ${win ? 'win' : 'lose'}"><span class="rb-stamp">${win ? '防守成功' : '中枢失守'}</span><span class="rb-code">INCIDENT-${String(stats.totalWaves).padStart(2, '0')}-${win ? 'CLEAR' : 'FAIL'}</span></div>
            <div class="report-summary"><p class="report-narrative">${esc(narrative)}</p><div class="report-topline"><div class="report-integrity"><span class="ri-num">${stats.integrity}%</span><span class="ri-label">中枢完整度 // CORE</span></div><div class="report-meta-chips"><span class="badge cyan">波次 ${stats.wavesCleared} / ${stats.totalWaves}</span><span class="badge gold">Boss 击溃 ${stats.bossKills}</span><span class="badge green">改道次数 ${stats.reroutes}</span></div></div></div>
          </div>
          <div class="report-section-title">关键指标 // KEY METRICS</div>
          <div class="report-grid">
            <div class="report-stat"><span class="rs-label">对局时长</span><span class="rs-value">${fmtTime(stats.time)}</span><span class="rs-sub">${stats.time.toFixed(1)} 秒</span></div>
            <div class="report-stat"><span class="rs-label">消灭敌人</span><span class="rs-value">${stats.kills}</span><span class="rs-sub">含复制体与召唤物</span></div>
            <div class="report-stat"><span class="rs-label">突破防线</span><span class="rs-value" style="color:${stats.leaks ? 'var(--red)' : 'var(--green)'}">${stats.leaks}</span><span class="rs-sub">进入出口的敌人数量</span></div>
            <div class="report-stat"><span class="rs-label">路由收敛</span><span class="rs-value">${stats.reroutes}</span><span class="rs-sub">入口路线变更次数</span></div>
            <div class="report-stat"><span class="rs-label">部署设备</span><span class="rs-value">${stats.towersBuilt}</span><span class="rs-sub">损毁 ${stats.towersLost} · 撤下 ${stats.towersSold}</span></div>
            <div class="report-stat"><span class="rs-label">升级 / 技能</span><span class="rs-value">${stats.upgrades} / ${stats.skillsUsed}</span><span class="rs-sub">升级次数 / 主动技能释放</span></div>
            <div class="report-stat"><span class="rs-label">道具投放</span><span class="rs-value">${stats.itemsUsed}</span><span class="rs-sub">情报与算力协议</span></div>
            <div class="report-stat"><span class="rs-label">造成伤害</span><span class="rs-value">${num(stats.damageDealt)}</span><span class="rs-sub">吸收护盾 ${num(stats.shieldAbsorbed)}</span></div>
            <div class="report-stat"><span class="rs-label">获得算力</span><span class="rs-value" style="color:var(--cyan-soft)">${num(stats.computeEarned)}</span><span class="rs-sub">剩余 ${num(stats.computeLeft)}</span></div>
            <div class="report-stat"><span class="rs-label">获得情报</span><span class="rs-value" style="color:#ffda9f">${num(stats.intelEarned)}</span><span class="rs-sub">剩余 ${num(stats.intelLeft)}</span></div>
            <div class="report-stat"><span class="rs-label">承受伤害</span><span class="rs-value">${num(stats.damageTaken)}</span><span class="rs-sub">设备受损总量</span></div>
            <div class="report-stat"><span class="rs-label">木马载荷 / 复制</span><span class="rs-value">${stats.payloads} / ${stats.clones}</span><span class="rs-sub">隐性击杀 / 蠕虫复制</span></div>
          </div>
          <div class="report-section-title">清除威胁构成 // THREAT BREAKDOWN</div>
          <div class="report-kills">${killChips || '<span class="muted" style="font-size:.76rem">未消灭任何威胁。</span>'}</div>
        </div>
        <div class="modal-foot"><button class="btn ghost" data-action="report-codex">${I('book')}查看图鉴</button><button class="btn" data-action="report-menu">${I('menu')}返回关卡选择</button><button class="btn primary" data-action="report-retry">${I('reset')}重开本图</button></div>
      </div></div>`;
    }

    /* ============================ CODEX ============================ */
    openCodex(tab, id) {
      this.app.audio.play('uiOpen');
      const wasOpen = !!this.el.modal.querySelector('.codex-overlay');
      this.codexState.tab = tab || (this.codexState.tab === 'threat' ? 'threat' : 'equipment');
      if (id) {
        this.codexState.id = id;
        this.codexState.group = C.TOWER_TYPES[id] ? 'towers' : (C.ITEM_TYPES[id] ? 'items' : (C.ENEMY_TYPES[id] ? (C.ENEMY_TYPES[id].boss ? 'bosses' : 'enemies') : 'misc'));
      }
      if (this.codexState.tab === 'threat') {
        if (this.codexState.group !== 'enemies' && this.codexState.group !== 'bosses') { this.codexState.group = 'enemies'; this.codexState.id = C.ENEMY_ORDER[0]; }
      } else {
        if (!['towers', 'items', 'world'].includes(this.codexState.group)) { this.codexState.group = 'towers'; this.codexState.id = 'firewall'; }
      }
      if (!this.el.modal.querySelector('.codex-overlay')) {
        this.el.modal.innerHTML = `<div class="overlay codex-overlay"><div class="modal codex-modal">
          <div class="modal-head codex-head"><div><div class="modal-kicker">CODEX // 图鉴 · 设备手册与威胁档案</div><div class="modal-title">汐域网络设备与威胁图鉴</div><div class="modal-sub">所有说明与实际战斗逻辑一致：分支改变作用方式，升级与选中面板同步更新。</div></div><button class="btn ghost small modal-close" data-action="close-codex">${I('close')}关闭 <span class="mono" style="opacity:.6">Esc</span></button></div>
          <div class="codex-tabs"><button class="codex-tab" data-action="codex-tab" data-tab="equipment">${I('book')}设备手册 · EQUIPMENT</button><button class="codex-tab" data-action="codex-tab" data-tab="threat">${I('radar')}威胁档案 · THREATS</button><span class="codex-hint">点击左侧条目切换 · 3D 模型实时预览</span></div>
          <div class="codex-layout"><div class="codex-list" id="codexList"></div><div class="codex-stage" id="codexStage"><div class="codex-controls" id="codexControls"></div><canvas id="codexCanvas"></canvas><div class="codex-bigicon hidden" id="codexBigIcon"></div><div class="codex-preview-tag" id="codexPreviewTag"></div></div><div class="codex-detail" id="codexDetail"></div></div>
        </div></div>`;
        this.app.onCodexCanvas($('#codexCanvas'));
        this.modalType = 'codex';
      }
      this.codexOpen = true;
      this.updateCodexContent();
      this.app.onCodexOpened(wasOpen);
    }
    closeCodex(silent) {
      if (!this.codexOpen && !this.el.modal.querySelector('.codex-overlay')) return;
      this.codexOpen = false;
      if (this.el.modal.querySelector('.codex-overlay')) {
        if (this.modalType === 'codex') { this.clearModal(); }
        else { const ov = this.el.modal.querySelector('.codex-overlay'); if (ov) ov.remove(); }
      }
      if (!silent) this.app.audio.play('uiClose');
      this.app.onCodexClosed();
    }
    codexTab(tab) { this.codexState.tab = tab; this.codexState.group = tab === 'threat' ? 'enemies' : 'towers'; this.codexState.id = tab === 'threat' ? C.ENEMY_ORDER[0] : 'firewall'; this.codexState.phase = 0; this.updateCodexContent(); this.app.audio.play('uiClick'); }
    codexSelect(id, group) { this.codexState.group = group; this.codexState.id = id; this.codexState.level = 1; this.codexState.phase = 0; this.codexState.branch = null; this.updateCodexContent(); this.app.audio.play('uiClick'); }

    updateCodexContent() {
      if (!this.el.modal.querySelector('.codex-modal')) return;
      const st = this.codexState;
      // tabs
      $$('.codex-tab', this.el.modal).forEach((b) => b.classList.toggle('active', b.dataset.tab === st.tab));
      // list
      let list = '';
      if (st.tab === 'equipment') {
        list += `<div class="codex-group-title">防御塔 // 6 DEVICES</div>` + C.TOWER_ORDER.map((id) => { const d = C.TOWER_TYPES[id]; return `<button class="codex-item ${st.group === 'towers' && st.id === id ? 'active' : ''}" data-action="codex-item" data-id="${id}" data-group="towers">${I(d.icon)}<span>${esc(d.name)}</span><span class="ci-sub">${esc(d.role)}</span></button>`; }).join('');
        list += `<div class="codex-group-title">情报道具与算力协议 // 3 ITEMS</div>` + C.ITEM_ORDER.map((id) => { const d = C.ITEM_TYPES[id]; return `<button class="codex-item ${st.group === 'items' && st.id === id ? 'active' : ''}" data-action="codex-item" data-id="${id}" data-group="items">${I(d.icon)}<span>${esc(d.name)}</span><span class="ci-sub">${d.resource === 'intel' ? '情报' : '算力'} ${d.cost}</span></button>`; }).join('');
        list += `<div class="codex-group-title">地形与状态 // FIELD MANUAL</div>` + C.TERRAIN_INFO.map((d) => `<button class="codex-item ${st.group === 'world' && st.id === d.id ? 'active' : ''}" data-action="codex-item" data-id="${d.id}" data-group="world">${I(d.icon)}<span>${esc(d.name)}</span><span class="ci-sub">地形</span></button>`).join('') + C.STATUS_INFO.map((d) => `<button class="codex-item ${st.group === 'world' && st.id === d.id ? 'active' : ''}" data-action="codex-item" data-id="${d.id}" data-group="world">${I(d.icon)}<span>${esc(d.name)}</span><span class="ci-sub">状态</span></button>`).join('');
      } else {
        list += `<div class="codex-group-title">普通威胁 // 6 THREAT CLASSES</div>` + C.ENEMY_ORDER.map((id) => { const d = C.ENEMY_TYPES[id]; return `<button class="codex-item ${st.group === 'enemies' && st.id === id ? 'active' : ''}" data-action="codex-item" data-id="${id}" data-group="enemies">${I(d.icon)}<span>${esc(d.name)}</span><span class="ci-sub">${esc(d.category)}</span></button>`; }).join('');
        list += `<div class="codex-group-title">Boss 级威胁 // 3 BOSSES</div>` + C.BOSS_ORDER.map((id) => { const d = C.ENEMY_TYPES[id]; return `<button class="codex-item ${st.group === 'bosses' && st.id === id ? 'active' : ''}" data-action="codex-item" data-id="${id}" data-group="bosses">${I(d.icon)}<span>${esc(d.name)}</span><span class="ci-sub">${esc(d.category)}</span></button>`; }).join('');
      }
      $('#codexList', this.el.modal).innerHTML = list;
      // controls and detail
      const controls = $('#codexControls', this.el.modal), detail = $('#codexDetail', this.el.modal), stage = $('#codexStage', this.el.modal);
      const canvasEl = $('#codexCanvas', this.el.modal), bigIcon = $('#codexBigIcon', this.el.modal), pt = $('#codexPreviewTag', this.el.modal);
      let ctrl = '', html = '', model = null, icon = null, tagText = '';
      if (st.group === 'towers') {
        const d = C.TOWER_TYPES[st.id]; if (!d) return;
        if (!st.branch || !d.branches || !d.branches.some((b) => b.id === st.branch)) st.branch = d.branches ? d.branches[0].id : null;
        ctrl = `<button class="seg-btn gold ${st.level === 1 ? 'active' : ''}" data-action="codex-level" data-level="1">1 级 · 基础</button><button class="seg-btn gold ${st.level === 2 ? 'active' : ''}" data-action="codex-level" data-level="2">2 级${d.branches ? ' · 分支' : ' · 强化'}</button>`;
        if (st.level === 2 && d.branches) ctrl += d.branches.map((b) => `<button class="seg-btn ${st.branch === b.id ? 'active' : ''}" data-action="codex-branch" data-branch="${b.id}">${esc(b.name)}</button>`).join('');
        model = { kind: st.id, opts: { level: st.level, branch: st.level === 2 ? st.branch : null } };
        const lv = st.level - 1; const stt = { hp: d.hp ? d.hp[lv] : 0, cost: d.costC, intel: d.placement === 'node' ? d.nodeIntel || 0 : 0 };
        if (d.range) stt.range = d.range[lv] + ' 格';
        if (d.atk) stt.atk = d.atk[lv];
        if (d.rate) stt.rate = d.rate[lv] + 's';
        if (d.cap) stt.cap = d.cap[lv];
        if (d.lureRadius) stt.lure = d.lureRadius[lv] + ' 格';
        if (d.heal) stt.heal = d.heal[lv] + '/s';
        if (st.level === 2 && d.branches) {
          const b = d.branches.find((x) => x.id === st.branch);
          if (b.hp != null) stt.hp = b.hp;
          if (b.range != null) stt.range = b.range + ' 格';
          if (b.atk != null) stt.atk = b.atk;
          if (b.rate != null) stt.rate = b.rate + 's';
          if (b.lureRadius != null) stt.lure = b.lureRadius + ' 格';
        }
        const statItems = [['生命', stt.hp], ['部署成本', stt.cost + ' 算力' + (stt.intel ? ' + ' + stt.intel + ' 情报' : '')], ['部署位置', d.placementLabel], ['升级成本', d.upgradeC + ' 算力' + (d.branchIntel ? ' + ' + d.branchIntel + ' 情报' : '')]];
        if (stt.range) statItems.push(['范围', stt.range]);
        if (stt.atk) statItems.push(['单发伤害', stt.atk]);
        if (stt.rate) statItems.push(['攻击间隔', stt.rate]);
        if (stt.cap) statItems.push(['阻挡容量', stt.cap + ' 单位']);
        if (stt.lure) statItems.push(['诱敌半径', stt.lure]);
        if (stt.heal) statItems.push(['治疗速率', stt.heal]);
        html += `<div class="cd-kicker">EQUIPMENT MANUAL // 防御塔</div><div class="cd-title">${esc(d.name)} <span class="cd-en">${esc(d.en)}</span></div><div class="cd-role"><span class="badge gold">${esc(d.role)}</span><span class="badge cyan">${esc(d.placementLabel)}</span><span class="badge ${st.level === 2 ? 'green' : 'cyan'}">Lv.${st.level}${st.level === 2 && d.branches ? ' · ' + esc(d.branches.find((b) => b.id === st.branch).name) : ''}</span></div><p class="cd-desc">${esc(d.desc)}</p><div class="cd-section"><div class="cd-section-title">当前等级数据</div><div class="cd-stat-grid">${statItems.map((x) => `<div class="cd-stat"><span class="cs-label">${esc(x[0])}</span><span class="cs-val">${esc(x[1])}</span></div>`).join('')}</div></div>`;
        if (st.level === 2 && d.branches) {
          const b = d.branches.find((x) => x.id === st.branch);
          html += `<div class="cd-section"><div class="cd-section-title">升级分支 · ${esc(b.name)}</div><div class="cd-branch-card"><div class="name">${esc(b.name)}<span class="badge gold">${esc(b.tag)}</span></div><div class="desc">${esc(b.desc)}</div></div><div class="cd-tip" style="margin-top:.4rem;font-size:.71rem">两个分支互斥，升到 2 级时二选一并消耗 ${d.branchIntel} 情报。</div></div>`;
        } else {
          html += `<div class="cd-section"><div class="cd-section-title">等级与升级</div><div class="cd-tip" style="margin-top:0">${esc((d.upgrades || []).join(' '))}</div>${d.branches ? `<div class="cd-branch" style="margin-top:.45rem">${d.branches.map((b) => `<div class="cd-branch-card"><div class="name">${esc(b.name)}<span class="badge gold">${esc(b.tag)}</span></div><div class="desc">${esc(b.desc)}</div></div>`).join('')}</div>` : ''}</div>`;
        }
        if (d.skill) html += `<div class="cd-section"><div class="cd-section-title">主动技能 · ${esc(d.skill.name)}</div><div class="cd-tip" style="margin-top:0"><b>${esc(d.skill.name)}：</b>${esc(d.skill.desc)}</div></div>`;
        html += `<div class="cd-tip"><b>作战提示：</b>${esc(d.tip)}</div>`;
        icon = d.icon; tagText = '3D 实时预览 // ' + d.en + ' · Lv.' + st.level;
      } else if (st.group === 'items') {
        const d = C.ITEM_TYPES[st.id]; if (!d) return;
        html += `<div class="cd-kicker">EQUIPMENT MANUAL // 应急道具</div><div class="cd-title">${esc(d.name)} <span class="cd-en">${esc(d.en)}</span></div><div class="cd-role"><span class="badge gold">${d.resource === 'intel' ? '情报道具' : '算力道具'}</span><span class="badge cyan">${esc(d.placeLabel)}</span></div><p class="cd-desc">${esc(d.desc)}</p><div class="cd-section"><div class="cd-section-title">协议参数</div><div class="cd-stat-grid"><div class="cd-stat"><span class="cs-label">消耗</span><span class="cs-val">${d.cost} ${d.resource === 'intel' ? '情报' : '算力'}</span></div><div class="cd-stat"><span class="cs-label">使用间隔</span><span class="cs-val">${d.cooldown} 秒</span></div><div class="cd-stat"><span class="cs-label">投放位置</span><span class="cs-val" style="font-size:.78rem">${esc(d.placeLabel)}</span></div>${d.duration ? `<div class="cd-stat"><span class="cs-label">持续时间</span><span class="cs-val">${d.duration} 秒</span></div>` : ''}${d.hp ? `<div class="cd-stat"><span class="cs-label">隔离器耐久</span><span class="cs-val">${d.hp}</span></div>` : ''}${d.radius ? `<div class="cd-stat"><span class="cs-label">影响半径</span><span class="cs-val">${d.radius} 格</span></div>` : ''}${d.healRatio ? `<div class="cd-stat"><span class="cs-label">恢复比例</span><span class="cs-val">${Math.round(d.healRatio * 100)}% 最大生命</span></div>` : ''}</div></div><div class="cd-tip"><b>使用提示：</b>${esc(d.tip)}</div><div class="cd-tip" style="border-color:rgba(255,177,74,.22)"><b>资源规则：</b>算力随游戏进程增长、消灭敌人与波次奖励回收；情报来自波次、重点威胁击杀与交战中持续守住隔离节点。两种资源不能互换。</div>`;
        icon = d.icon; tagText = '道具卡片 // ' + d.en;
      } else if (st.group === 'world') {
        const d = C.TERRAIN_INFO.find((x) => x.id === st.id) || C.STATUS_INFO.find((x) => x.id === st.id); if (!d) return;
        const isStatus = C.STATUS_INFO.some((x) => x.id === st.id);
        html += `<div class="cd-kicker">FIELD MANUAL // 地形与状态</div><div class="cd-title">${esc(d.name)} <span class="cd-en">${isStatus ? 'STATUS' : 'TERRAIN'}</span></div><div class="cd-role"><span class="badge gold">${isStatus ? '战斗状态' : '地块类型'}</span></div><p class="cd-desc">${esc(d.desc)}</p>`;
        if (d.id === 'node') html += `<div class="cd-tip"><b>再隔离冷却：</b>节点恢复直通后会进入 ${C.NODE_COOLDOWN} 秒再隔离冷却，期间无法再次隔离。撤下或损毁节点上的设备、应急隔离器到期 / 被摧毁、节点被洪泛团或 Boss 打通，都会恢复直通并触发冷却。</div>`;
        if (d.id === 'old') html += `<div class="cd-tip"><b>路由权重：</b>旧链路的通行成本约为普通链路的 1.8 倍，同时移动速度降低。敌人的寻路会将其计入，所以协议降级可能让整条路线改道。</div>`;
        if (d.id === 'cooldown') html += `<div class="cd-tip"><b>设计意图：</b>隔离不是无代价的开关；冷却、消耗与敌人对节点设备的攻击共同约束反复改道，避免敌人在两条路之间无限折返。</div>`;
        icon = d.icon; tagText = (isStatus ? '状态说明 // ' : '地形说明 // ') + d.name;
      } else {
        const d = C.ENEMY_TYPES[st.id]; if (!d) return;
        const isBoss = !!d.boss;
        ctrl = '';
        if (isBoss && d.phases) ctrl = d.phases.map((p, i) => `<button class="seg-btn gold ${st.phase === i ? 'active' : ''}" data-action="codex-phase" data-phase="${i}">阶段 ${i + 1} · ${esc(p)}</button>`).join('');
        const tHidden = st.trojanHidden !== false;
        if (st.id === 'trojan') ctrl = `<button class="seg-btn ${tHidden ? 'active' : ''}" data-action="codex-trojan-state" data-hidden="1">伪装状态 · 包裹</button><button class="seg-btn ${!tHidden ? 'active' : ''}" data-action="codex-trojan-state" data-hidden="0">显形状态 · 虫体</button>`;
        model = { kind: st.id, opts: { phase: st.phase || 0, hidden: st.id === 'trojan' ? tHidden : false } };
        const stats = [['生命', d.hp], ['移动速度', d.speed + ' 格/秒'], ['中枢伤害', d.leak], ['阻挡占用', d.block || 0], ['算力回收', d.bounty], ['情报回收', d.intel || 0]];
        if (d.melee) stats.push(['近战伤害', d.melee.dmg], ['近战间隔', d.melee.interval + 's']);
        if (d.ranged) stats.push(['远程伤害', d.ranged.dmg], ['射程', d.ranged.range + ' 格'], ['加密时长', d.ranged.encrypt + 's']);
        if (d.aura) stats.push(['护盾光环', d.aura.radius + ' 格'], ['护盾值', d.aura.shield]);
        html += `<div class="cd-kicker">${isBoss ? 'BOSS ARCHIVE // 核心威胁' : 'THREAT ARCHIVE // 威胁档案'}</div><div class="cd-title">${esc(d.name)} <span class="cd-en">${esc(d.en)}</span></div><div class="cd-role"><span class="badge ${isBoss ? 'boss' : 'red'}">${esc(d.category)}</span>${isBoss ? '<span class="badge cyan">Boss · 阶段变化</span>' : ''}</div><p class="cd-desc">${esc(d.desc)}</p><div class="cd-section"><div class="cd-section-title">基础数据</div><div class="cd-stat-grid">${stats.map((x) => `<div class="cd-stat"><span class="cs-label">${esc(x[0])}</span><span class="cs-val" style="font-size:.84rem">${esc(x[1])}</span></div>`).join('')}</div><div class="codex-footnote" style="margin-top:.35rem">* 普通威胁的实际生命随波次与地图难度提升；Boss 拥有独立生命与阶段。</div></div>`;
        if (isBoss && d.phases) html += `<div class="cd-section"><div class="cd-section-title">阶段与行为</div>${d.phases.map((p, i) => `<div class="cd-phase-row"><span class="n">阶段 ${i + 1}</span><span><b style="color:#fff0f1">${esc(p)}</b> — ${esc(this.bossPhaseDesc(d.id, i))}</span></div>`).join('')}</div>`;
        html += `<div class="cd-tip"><b>战术应对：</b>${esc(d.tactics)}</div><div class="cd-tip" style="border-color:rgba(255,110,120,.2)"><b>识别要点：</b>${esc(this.enemyTell(d.id))}</div>`;
        icon = d.icon; tagText = '3D 实时预览 // ' + d.en + (isBoss ? ' · 阶段 ' + ((st.phase || 0) + 1) : (st.id === 'trojan' ? (tHidden ? ' · 伪装状态' : ' · 显形状态') : ''));
      }
      controls.innerHTML = ctrl;
      detail.innerHTML = html;
      if (model) {
        canvasEl.classList.remove('hidden'); bigIcon.classList.add('hidden');
        this.app.setCodexModel(model.kind, model.opts, true);
      } else {
        canvasEl.classList.add('hidden'); bigIcon.classList.remove('hidden');
        bigIcon.innerHTML = I(icon || 'hint');
        this.app.setCodexModel(null, null, true);
      }
      pt.textContent = tagText;
    }

    bossPhaseDesc(id, i) {
      if (id === 'boss_wankui') return i === 0 ? '以僵尸网络群体控制推进，定期发动“洪峰”冲击被隔离节点，重创节点上的塔并冲毁隔离器；会改选不会封死道路的目标。' : '生命降至 60% 后崩解繁殖：立即释放成群蠕虫，之后持续召唤更多蠕虫，增加节点与阻挡塔的压力。';
      if (id === 'boss_shenlou') return i === 0 ? '在前方链路制造“伪路由”黑洞，先预警再截断通行 6.5 秒，迫使各入口改道；黑洞位置会避开任何会封死入口或地面敌人的选择。' : '生命降至 60% 后发动“路由风暴”：先预警 1.6 秒，随后移除并削弱附近塔的护盾并造成伤害，之后周期性再次发动。';
      return i === 0 ? '潜伏状态：未显形时无法被远程单体攻击主动选中；沙箱检测、旧工控总线或阻挡会使其显形。' : (i === 1 ? '提权：获得 35% 护甲减伤并放出 4 个木马（部分伪装）；不再保持潜伏。' : '破坏：预警后锁死前方一段运维环 8.5 秒，迫使各入口路线重新收敛；之后周期性再次锁路。');
    }
    enemyTell(id) {
      const t = { worm: '暗红色分节蠕虫，发光环节；被挡住时会张口撕咬防火墙。', flood: '臃肿的暗红/紫色数据团块，前方带冲撞撞板；会脱离路线扑向被隔离节点。', trojan: '未显形时是带丝带与面单的封装包裹；被检测或阻挡后裂开为带节肢的紫色虫体。', ransomware: '披袍持钥匙法杖的紫色身影，胸前挂发光挂锁；远程紫色弹道会施加加密。', hotspot: '悬在高空的暗色无人机，带信号环与下射无线光束；只有拦截器能攻击。', packer: '披甲蟹形支援单位，背部发射环；为附近友军套上橙金色六边形护盾。', boss_wankui: '悬浮的多面傀儡，周围环绕小面具与操纵线，血怒后环上出现幽灵蠕虫。', boss_shenlou: '巨大的独眼幻影，镜面屏幕状翼片环绕；血怒后碎片旋转加快并出现更多伪路由标识。', boss_zheying: '高耸的三面黑袍核心，手臂与缆线如触须；提权后护甲展开，破坏阶段转为赤红并锁死运维环。' };
      return t[id] || '';
    }

    /* ============================ DEMO UI ============================ */
    startDemoUI(demo) {
      this.el.battle.classList.add('demo-mode');
      this.el.demoLayer.classList.remove('hidden');
      this.el.demoProgress.classList.remove('hidden');
      this.el.cursorLayer.classList.remove('hidden');
      this.el.cursor.style.display = '';
      this.el.demoBadgeText.textContent = '实战演示 ' + (demo.index + 1) + ' · ' + demo.title;
      this.el.demoMeta.textContent = '实战演示 DEMO ' + String(demo.index + 1).padStart(2, '0') + ' // ' + demo.title + ' · ' + demo.subtitle + ' · ' + Math.round(demo.duration) + 's';
      this.el.demoProgressFill.style.width = '0%'; this.lastCaption = '';
      this.el.demoSubtitleText.textContent = '';
      this.setVirtualCursor(window.innerWidth * 0.56, window.innerHeight * 0.58, false, '');
      this.el.cursor.classList.remove('down', 'ripple');
    }
    stopDemoUI() {
      this.el.battle.classList.remove('demo-mode');
      this.el.demoLayer.classList.add('hidden'); this.el.demoProgress.classList.add('hidden'); this.el.cursorLayer.classList.add('hidden');
    }
    updateDemoUI(demo, time, cursor, caption) {
      this.el.demoProgressFill.style.width = Math.max(0, Math.min(100, time / demo.duration * 100)) + '%';
      if (caption !== this.lastCaption) { this.lastCaption = caption || ''; this.el.demoSubtitleText.textContent = caption || ''; this.el.demoSubtitle.style.visibility = caption ? 'visible' : 'hidden'; }
      if (cursor) this.setVirtualCursor(cursor.x, cursor.y, cursor.down, cursor.tip, cursor.showTip);
    }
    setVirtualCursor(x, y, down, tip, showTip) {
      this.el.cursor.style.transform = `translate(${Math.round(x - 4)}px, ${Math.round(y - 3)}px)`;
      this.el.cursor.classList.toggle('down', !!down);
      if (tip != null && this.el.cursorTip.textContent !== tip) this.el.cursorTip.textContent = tip;
      this.el.cursor.classList.toggle('show-tip', !!showTip && !!tip);
    }
    pulseCursor() {
      const c = this.el.cursor; c.classList.remove('ripple'); void c.offsetWidth; c.classList.add('ripple');
    }
    hideVirtualCursor() { this.el.cursorLayer.classList.add('hidden'); }
  }

  CG.GameUI = GameUI;
})(typeof window !== 'undefined' ? window : globalThis);
