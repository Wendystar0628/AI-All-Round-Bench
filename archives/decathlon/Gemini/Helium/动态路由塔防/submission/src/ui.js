// Unified Daemon OS UI controller for 《网络安全攻防战》
import {
  TOWER_DEFS,
  TOWER_ORDER,
  ITEM_DEFS,
  ITEM_ORDER,
  ENEMY_DEFS,
  ENEMY_ORDER,
  BOSS_DEFS,
  BOSS_ORDER,
  STATUS_DEFS,
  TERRAIN_TYPES,
  SELL_REFUND_RATE,
} from './constants.js';
import { GAME_MAPS, MAP_ORDER } from './maps.js';

export const UNIT_ICONS = {
  firewall: `<svg viewBox="0 0 36 36" fill="none"><path d="M18 3L5 8v10c0 8 5.5 13 13 15 7.5-2 13-7 13-15V8L18 3z" fill="rgba(56,189,248,0.22)" stroke="#38bdf8" stroke-width="2.2"/><path d="M12 12v12M18 10v16M24 12v12" stroke="#e0f2fe" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  honeypot: `<svg viewBox="0 0 36 36" fill="none"><polygon points="18,4 30,11 30,25 18,32 6,25 6,11" fill="rgba(251,191,36,0.2)" stroke="#fbbf24" stroke-width="2.2"/><circle cx="18" cy="18" r="5" fill="#fbbf24"/><path d="M18 9v3M18 24v3M10 18h3M23 18h3" stroke="#fef3c7" stroke-width="2" stroke-linecap="round"/></svg>`,
  airgap: `<svg viewBox="0 0 36 36" fill="none"><rect x="4" y="7" width="11" height="22" rx="2" fill="rgba(16,185,129,0.25)" stroke="#10b981" stroke-width="2.2"/><rect x="21" y="7" width="11" height="22" rx="2" fill="rgba(16,185,129,0.25)" stroke="#10b981" stroke-width="2.2"/><path d="M18 5v26" stroke="#fbbf24" stroke-width="2.4" stroke-dasharray="3 3"/></svg>`,
  interceptor: `<svg viewBox="0 0 36 36" fill="none"><circle cx="14" cy="21" r="8" fill="rgba(96,165,250,0.2)" stroke="#60a5fa" stroke-width="2.2"/><path d="M16 17L31 7M19 20l13-6" stroke="#e0f2fe" stroke-width="2.4" stroke-linecap="round"/><circle cx="14" cy="21" r="2.8" fill="#60a5fa"/></svg>`,
  sandbox: `<svg viewBox="0 0 36 36" fill="none"><polygon points="18,4 31,18 18,32 5,18" fill="rgba(167,139,250,0.2)" stroke="#a78bfa" stroke-width="2.2"/><circle cx="18" cy="18" r="5.5" stroke="#ddd6fe" stroke-width="2" stroke-dasharray="3 2"/><circle cx="18" cy="18" r="2" fill="#a78bfa"/></svg>`,
  repair: `<svg viewBox="0 0 36 36" fill="none"><circle cx="18" cy="18" r="13" fill="rgba(52,211,153,0.18)" stroke="#34d399" stroke-width="2.2"/><path d="M18 10v16M10 18h16" stroke="#ecfdf5" stroke-width="3.6" stroke-linecap="round"/></svg>`,
  isolator: `<svg viewBox="0 0 36 36" fill="none"><polygon points="18,5 29,12 29,24 18,31 7,24 7,12" fill="rgba(245,158,11,0.22)" stroke="#f59e0b" stroke-width="2.2"/><path d="M18 11v8M18 23h.01" stroke="#fef3c7" stroke-width="3" stroke-linecap="round"/></svg>`,
  downgrade: `<svg viewBox="0 0 36 36" fill="none"><circle cx="18" cy="18" r="12" fill="rgba(251,191,36,0.16)" stroke="#fbbf24" stroke-width="2.2" stroke-dasharray="4 3"/><path d="M18 11v12m0 0l-5-5m5 5l5-5" stroke="#fef3c7" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  restore: `<svg viewBox="0 0 36 36" fill="none"><path d="M10 18a8 8 0 1 1 2.3 5.7" stroke="#34d399" stroke-width="2.4" stroke-linecap="round"/><path d="M10 12v6h6" stroke="#34d399" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M18 13v10M13 18h10" stroke="#ecfdf5" stroke-width="2" stroke-linecap="round"/></svg>`,
};

export function createUI(callbacks) {
  const root = document.getElementById('app');

  // Inject structured DOM
  const hudHTML = `
    <div id="float-layer"></div>
    <div id="boss-bar" class="panel hidden">
      <div class="boss-hdr">
        <span id="boss-name">首领</span>
        <span class="boss-phase-tag" id="boss-phase">阶段 1</span>
      </div>
      <div class="boss-track"><div class="boss-fill" id="boss-fill" style="width:100%"></div></div>
    </div>
    <div id="drag-tooltip" class="hidden"></div>
    <div id="toast-bar"></div>

    <!-- Top Persistent HUD -->
    <div id="hud-top">
      <div class="panel hud-group">
        <div class="stat-chip stat-compute" title="算力：部署/升级设备与备份还原">
          <span class="lbl">算力</span><span class="val mono" id="hud-compute">0</span>
        </div>
        <div class="stat-chip stat-intel" title="情报：隔离交换节点、分支升级与情报道具">
          <span class="lbl">情报</span><span class="val mono" id="hud-intel">0</span>
        </div>
        <div class="stat-chip stat-core" id="hud-core-chip" title="中枢完整度：归零则防线失守">
          <span class="lbl">中枢完整度</span>
          <div class="core-bar"><div class="core-bar-fill" id="hud-core-fill" style="width:100%"></div></div>
          <span class="val mono" id="hud-core">20/20</span>
        </div>
        <div class="stat-chip stat-wave">
          <span class="lbl">波次</span><span class="val mono" id="hud-wave">0/14</span>
        </div>
        <button class="hud-btn primary" id="btn-next-wave" title="立即发起下一波入侵">发起波次</button>
      </div>

      <div class="panel hud-group">
        <button class="hud-btn" id="btn-speed-1">1×</button>
        <button class="hud-btn" id="btn-speed-2">2×</button>
        <button class="hud-btn" id="btn-pause">暂停</button>
        <button class="hud-btn" id="btn-reset-cam" title="回到默认全局视角 (H)">视角复位</button>
        <button class="hud-btn active" id="btn-forecast">流量预报</button>
        <button class="hud-btn" id="btn-codex">设备手册</button>
        <button class="hud-btn" id="btn-mute">静音</button>
        <button class="hud-btn" id="btn-menu">菜单</button>
      </div>
    </div>

    <!-- Left Traffic Forecast Panel -->
    <div id="forecast-panel" class="panel">
      <div class="panel-title">
        <span>流量预报</span>
        <span class="mono" id="forecast-wave-tag" style="color:var(--text-dim);font-size:0.86em;">第 1 波</span>
      </div>
      <div id="forecast-body"></div>
    </div>

    <!-- Right Inspector Panel -->
    <div id="inspector-panel" class="panel hidden"></div>

    <!-- Bottom Log Pill -->
    <div id="log-box" class="panel"></div>

    <!-- Aiming Hint Banner -->
    <div id="aim-banner" class="panel hidden">移动鼠标设定【拦截器】攻击朝向 · 左键确认部署 · 右键 / Esc 取消</div>

    <!-- Bottom Deployment Deck -->
    <div id="hud-bottom" class="panel">
      <div class="deck-group">
        <div class="deck-group-label">阻挡 / 隔离 (链路 · 节点)</div>
        <div class="deck-cards" id="deck-front"></div>
      </div>
      <div class="deck-divider"></div>
      <div class="deck-group">
        <div class="deck-group-label">远程 / 检测 / 治疗 (设备平台)</div>
        <div class="deck-cards" id="deck-plat"></div>
      </div>
      <div class="deck-divider"></div>
      <div class="deck-group">
        <div class="deck-group-label">应急道具</div>
        <div class="deck-cards" id="deck-items"></div>
      </div>
    </div>

    <!-- Main Menu / Level Select Overlay -->
    <div id="menu-overlay">
      <div class="menu-brand">
        <div class="brand-kicker">AUTONOMOUS DOMAIN · XIYU // DAEMON OS v2.4</div>
        <h1 class="brand-title">网络安全攻防战</h1>
        <p class="brand-desc">
          自治域“汐域”遭攻击组织“蛰影”全网渗透。作为守护进程，你将在悬浮的立体网络中部署防御设备、隔离交换节点、动态重塑入侵路线，在保持各入口连通的前提下守护全域中枢。
        </p>
      </div>

      <div class="menu-bottom-dock">
        <div class="map-cards" id="menu-map-cards"></div>

        <div class="menu-footer">
          <div class="demo-strip">
            <span class="demo-strip-lbl">实战演示：</span>
            <button class="hud-btn amber" data-demo="demo-1">1. 分段取舍</button>
            <button class="hud-btn amber" data-demo="demo-2">2. 旁路直通</button>
            <button class="hud-btn amber" data-demo="demo-3">3. 蛰影现身</button>
          </div>
          <div style="display:flex;gap:0.65rem;flex-wrap:wrap;">
            <button id="menu-btn-codex">设备手册 &amp; 威胁档案</button>
            <button id="menu-btn-settings">音频设置</button>
            <button class="primary" id="menu-btn-start" style="padding:0.58rem 1.85rem;font-size:1.05em;">进入防线</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Demo Overlay (Subtitles + Exit + Virtual Cursor) -->
    <div id="demo-overlay" class="hidden">
      <div id="demo-header" class="panel">
        <span style="color:var(--accent-amber);font-weight:700;" id="demo-badge">实战演示</span>
        <button class="danger" id="btn-exit-demo" style="padding:0.28rem 0.72rem;">退出演示</button>
      </div>
      <div id="demo-subtitle-wrap">
        <div id="demo-subtitle"></div>
        <div id="demo-progress"><div id="demo-progress-fill"></div></div>
      </div>
      <svg id="virtual-cursor" class="hidden" viewBox="0 0 28 28">
        <path d="M3 2 L24 13 L14 15.5 L11.5 25 Z" fill="#eef6ff" stroke="#0b192c" stroke-width="2" stroke-linejoin="round"/>
      </svg>
      <div id="virtual-cursor-drag-ghost" class="hidden"></div>
      <div id="cursor-ripple" class="cursor-ripple"></div>
    </div>

    <!-- Unified Modal Backdrop (Codex / Pause Menu / Settings / Incident Report) -->
    <div id="modal-backdrop" class="modal-backdrop hidden">
      <div class="panel modal-box" id="modal-box">
        <div class="modal-hdr">
          <div class="modal-title" id="modal-title"></div>
          <button id="modal-close">关闭</button>
        </div>
        <div class="modal-tabs" id="modal-tabs"></div>
        <div class="modal-body" id="modal-body"></div>
      </div>
    </div>
  `;

  root.insertAdjacentHTML('beforeend', hudHTML);

  const el = (id) => document.getElementById(id);

  // Build deck cards once
  function createCard(kind, isItem) {
    const def = isItem ? ITEM_DEFS[kind] : TOWER_DEFS[kind];
    const div = document.createElement('div');
    div.className = 'unit-card';
    div.dataset.kind = kind;
    div.dataset.isItem = isItem ? '1' : '0';
    const costHtml = isItem
      ? (def.costType === 'intel'
          ? `<span class="cost-intel">情报 ${def.cost}</span>`
          : `<span class="cost-compute">算力 ${def.cost}</span>`)
      : `<span class="cost-compute">算力 ${def.cost}</span>${def.nodeIntelCost ? `<span class="cost-intel">节点${def.nodeIntelCost}</span>` : ''}`;
    div.innerHTML = `
      <div class="card-svg">${UNIT_ICONS[kind]}</div>
      <div class="card-name">${def.name}</div>
      <div class="card-role">${isItem ? def.targetLabel : def.role}</div>
      <div class="card-cost">${costHtml}</div>
      <div class="card-cd-mask hidden" id="cd-${kind}"></div>
    `;
    div.title = isItem ? def.desc : `${def.placementLabel} · ${def.summary}`;

    div.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      callbacks.onCardPointerDown(kind, isItem, e);
    });
    return div;
  }

  for (const k of ['firewall', 'honeypot', 'airgap']) el('deck-front').appendChild(createCard(k, false));
  for (const k of ['interceptor', 'sandbox', 'repair']) el('deck-plat').appendChild(createCard(k, false));
  for (const k of ITEM_ORDER) el('deck-items').appendChild(createCard(k, true));

  // Build Menu Map Cards
  let selectedMenuMap = 'intranet';
  function renderMenuMapCards() {
    const box = el('menu-map-cards');
    box.innerHTML = '';
    for (const mid of MAP_ORDER) {
      const m = GAME_MAPS[mid];
      const card = document.createElement('div');
      card.className = `panel map-card${selectedMenuMap === mid ? ' active' : ''}`;
      card.innerHTML = `
        <div class="map-card-diff">${m.difficulty} · ${m.entries.length} 入口 / ${m.exits.length} 出口</div>
        <div class="map-card-title">${m.name}</div>
        <div class="map-card-sub">${m.subtitle}</div>
        <div class="map-card-desc">${m.lore}</div>
      `;
      card.addEventListener('click', () => {
        selectedMenuMap = mid;
        renderMenuMapCards();
        callbacks.onMenuSelectMap(mid);
      });
      box.appendChild(card);
    }
  }
  renderMenuMapCards();

  // Wire top buttons
  el('btn-next-wave').addEventListener('click', () => callbacks.onStartWave());
  el('btn-speed-1').addEventListener('click', () => callbacks.onSetSpeed(1));
  el('btn-speed-2').addEventListener('click', () => callbacks.onSetSpeed(2));
  el('btn-pause').addEventListener('click', () => callbacks.onTogglePause());
  el('btn-reset-cam').addEventListener('click', () => callbacks.onResetCamera());
  el('btn-forecast').addEventListener('click', () => {
    const p = el('forecast-panel');
    p.classList.toggle('hidden');
    el('btn-forecast').classList.toggle('active', !p.classList.contains('hidden'));
  });
  el('btn-codex').addEventListener('click', () => openCodex('towers'));
  el('btn-mute').addEventListener('click', () => callbacks.onToggleMute());
  el('btn-menu').addEventListener('click', () => openPauseMenu());

  el('menu-btn-start').addEventListener('click', () => callbacks.onStartGame(selectedMenuMap));
  el('menu-btn-codex').addEventListener('click', () => openCodex('towers'));
  el('menu-btn-settings').addEventListener('click', () => openSettingsModal());
  el('btn-exit-demo').addEventListener('click', () => callbacks.onExitDemo());
  document.querySelectorAll('[data-demo]').forEach((b) => {
    b.addEventListener('click', () => callbacks.onStartDemo(b.dataset.demo));
  });

  el('modal-close').addEventListener('click', () => closeModal());
  el('modal-backdrop').addEventListener('click', (e) => {
    if (e.target === el('modal-backdrop')) closeModal();
  });

  let pausedByMenu = false;
  function showModal(title, tabsHTML, bodyHTML) {
    el('modal-title').textContent = title;
    el('modal-tabs').innerHTML = tabsHTML;
    el('modal-body').innerHTML = bodyHTML;
    el('modal-backdrop').classList.remove('hidden');
  }
  function closeModal() {
    el('modal-backdrop').classList.add('hidden');
    if (pausedByMenu) {
      pausedByMenu = false;
      callbacks.onSetPaused?.(false);
    }
  }

  function openCodex(tab = 'towers') {
    const tabs = [
      { id: 'towers', label: '设备手册' },
      { id: 'threats', label: '威胁档案' },
      { id: 'items', label: '道具 / 状态 / 地形' },
      { id: 'controls', label: '操作指南' },
    ];
    const tabsHTML = tabs.map((t) => `<button class="hud-btn${t.id === tab ? ' active' : ''}" data-ctab="${t.id}">${t.label}</button>`).join('');
    let bodyHTML = '';

    if (tab === 'towers') {
      bodyHTML = `<div class="codex-grid">${TOWER_ORDER.map((k) => {
        const d = TOWER_DEFS[k];
        let extra = `<p style="color:#93c5fd;">${d.lv2Summary}</p>`;
        if (d.skill) extra += `<p style="color:#6ee7b7;">主动技能【${d.skill.name}】(${d.skill.cd}s)：${d.skill.desc}</p>`;
        if (d.branches) {
          extra += Object.values(d.branches).map((br) => `<p style="color:#fde68a;">分支·${br.name} (${br.computeCost}算力 / ${br.intelCost}情报)：${br.desc}</p>`).join('');
        }
        return `<div class="codex-card">
          <h4><span>${d.name}</span><span class="codex-tag">${d.placementLabel}</span></h4>
          <p><strong style="color:#38bdf8;">算力 ${d.cost}</strong>${d.nodeIntelCost ? ` · <strong style="color:#fbbf24;">节点隔离 +${d.nodeIntelCost}情报</strong>` : ''} · 生命 ${d.maxHp}</p>
          <p>${d.summary}</p>
          ${extra}
        </div>`;
      }).join('')}</div>`;
    } else if (tab === 'threats') {
      const enemies = ENEMY_ORDER.map((k) => {
        const d = ENEMY_DEFS[k];
        return `<div class="codex-card">
          <h4><span>${d.name}</span><span class="codex-tag">${d.tag}</span></h4>
          <p>生命 ${d.hp} · 攻 ${d.dmg || '-'} · 速 ${d.speed.toFixed(2)} · ${d.flying ? '飞行' : `阻挡 ${d.blockCost}`} · 核心 ${d.coreDmg}</p>
          <p>${d.summary}</p>
        </div>`;
      }).join('');
      const bosses = BOSS_ORDER.map((k) => {
        const b = BOSS_DEFS[k];
        return `<div class="codex-card" style="border-color:rgba(244,63,94,0.55);">
          <h4><span style="color:#fda4af;">首领 · ${b.name}</span><span class="codex-tag">第 ${b.wave} 波</span></h4>
          <p>${b.title} · 生命 ${b.hp} · 核心伤害 ${b.coreDmg}</p>
          <p>${b.summary}</p>
        </div>`;
      }).join('');
      bodyHTML = `<div class="codex-grid">${enemies}${bosses}</div>`;
    } else if (tab === 'items') {
      const items = ITEM_ORDER.map((k) => {
        const it = ITEM_DEFS[k];
        return `<div class="codex-card">
          <h4><span>${it.name}</span><span class="codex-tag">冷却 ${it.cd}s · ${it.costType === 'intel' ? '情报' : '算力'} ${it.cost}</span></h4>
          <p>目标：${it.targetLabel}</p><p>${it.desc}</p>
        </div>`;
      }).join('');
      const statuses = Object.values(STATUS_DEFS).map((s) => `<div class="codex-card">
        <h4><span style="color:${s.color};">${s.name}</span><span class="codex-tag">状态</span></h4>
        <p>${s.desc}</p><p style="color:#94a3b8;">解除/应对：${s.counter}</p>
      </div>`).join('');
      const terrains = Object.values(TERRAIN_TYPES).map((tr) => `<div class="codex-card">
        <h4><span style="color:${tr.color};">${tr.name}</span><span class="codex-tag">${tr.short}</span></h4>
        <p>${tr.desc}</p>
      </div>`).join('');
      bodyHTML = `<div class="codex-grid">${items}${statuses}${terrains}</div>`;
    } else {
      bodyHTML = `<div class="codex-grid" style="grid-template-columns:repeat(2,1fr);">
        <div class="codex-card"><h4><span>镜头操作（同 Blender）</span></h4><p>中键拖动：环绕旋转视角<br>Shift + 中键拖动：平移视角<br>鼠标滚轮：缩放<br>H 键或“视角复位”按钮：回到全局默认视角</p></div>
        <div class="codex-card"><h4><span>部署与朝向</span></h4><p>左键从底部栏拖放卡片到地图，或点击卡片后再点击地块。放置【拦截器】时可移动鼠标设定攻击扇区朝向，左键确认、右键或 Esc 取消。</p></div>
        <div class="codex-card"><h4><span>动态改道规则</span></h4><p>隔离交换节点前会实时预览各入口新路线。若操作将封死任何入口或场上地面敌人，操作将被阻止并红框标注原因，不扣除资源。解除隔离后节点有 6 秒冷却。</p></div>
        <div class="codex-card"><h4><span>快捷键</span></h4><p>Space：暂停 / 继续<br>1 / 2：切换 1× / 2× 游戏速度<br>Esc：取消部署 / 关闭弹窗<br>M：静音切换</p></div>
      </div>`;
    }

    showModal('守护进程终端 · 图鉴与说明', tabsHTML, bodyHTML);
    el('modal-tabs').querySelectorAll('[data-ctab]').forEach((b) => {
      b.addEventListener('click', () => openCodex(b.dataset.ctab));
    });
  }

  function openSettingsModal() {
    const a = callbacks.getAudioState();
    const html = `
      <div class="setting-row"><span>主音量</span><input type="range" id="vol-master" min="0" max="1" step="0.02" value="${a.masterVol}"><span class="mono" id="val-master">${Math.round(a.masterVol * 100)}%</span></div>
      <div class="setting-row"><span>背景音乐与环境声</span><input type="range" id="vol-music" min="0" max="1" step="0.02" value="${a.musicVol}"><span class="mono" id="val-music">${Math.round(a.musicVol * 100)}%</span></div>
      <div class="setting-row"><span>战斗与界面音效</span><input type="range" id="vol-sfx" min="0" max="1" step="0.02" value="${a.sfxVol}"><span class="mono" id="val-sfx">${Math.round(a.sfxVol * 100)}%</span></div>
      <div class="setting-row"><span>总静音</span><button id="btn-modal-mute" class="${a.muted ? 'danger' : ''}">${a.muted ? '已静音（点击开启）' : '声音开启（点击静音）'}</button></div>
    `;
    showModal('音频设置', '', html);
    ['master', 'music', 'sfx'].forEach((ch) => {
      const inp = el(`vol-${ch}`);
      inp.addEventListener('input', () => {
        const v = parseFloat(inp.value);
        el(`val-${ch}`).textContent = `${Math.round(v * 100)}%`;
        callbacks.onSetVolume(ch, v);
      });
    });
    el('btn-modal-mute').addEventListener('click', () => {
      const muted = callbacks.onToggleMute();
      el('btn-modal-mute').textContent = muted ? '已静音（点击开启）' : '声音开启（点击静音）';
      el('btn-modal-mute').className = muted ? 'danger' : '';
    });
  }

  function openPauseMenu() {
    if (callbacks.isPaused && !callbacks.isPaused()) {
      pausedByMenu = true;
      callbacks.onSetPaused?.(true);
    }
    const html = `
      <div style="display:flex;flex-direction:column;gap:0.7rem;max-width:340px;margin:1rem auto;">
        <button class="primary" id="pm-resume">继续战斗</button>
        <button id="pm-restart">重开本图</button>
        <button id="pm-settings">音频设置</button>
        <button id="pm-codex">设备手册 / 威胁档案</button>
        <button class="amber" id="pm-levels">返回关卡选择</button>
      </div>
    `;
    showModal('系统菜单', '', html);
    el('pm-resume').addEventListener('click', () => closeModal());
    el('pm-restart').addEventListener('click', () => { pausedByMenu = false; callbacks.onSetPaused?.(false); closeModal(); callbacks.onRestartMap(); });
    el('pm-settings').addEventListener('click', () => openSettingsModal());
    el('pm-codex').addEventListener('click', () => openCodex('towers'));
    el('pm-levels').addEventListener('click', () => { pausedByMenu = false; callbacks.onSetPaused?.(false); closeModal(); callbacks.onReturnMenu(); });
  }

  function openEventReport(engine, victory) {
    const s = engine.stats;
    const mins = Math.floor(s.duration / 60);
    const secs = Math.floor(s.duration % 60);
    const killRows = Object.entries(s.killsByType).map(([k, v]) => {
      const def = ENEMY_DEFS[k] || BOSS_DEFS[k];
      return `<span class="threat-pill">${def?.name || k} × ${v}</span>`;
    }).join('') || '<span style="color:var(--text-dim);">无消灭记录</span>';
    const html = `
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.6rem;">
        <div>
          <span class="report-stamp ${victory ? 'win' : 'loss'}">${victory ? '事件已处置 · CLEAR' : '中枢失守 · BREACH'}</span>
          <span style="margin-left:0.7rem;color:var(--text-dim);">拓扑：${engine.map.name} · 剩余完整度 ${engine.coreHp}/${engine.coreMaxHp}</span>
        </div>
        <span class="mono" style="color:var(--accent);">耗时 ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}</span>
      </div>
      <div class="report-grid">
        <div class="report-cell"><div class="num">${s.kills}</div><div class="lbl">清除威胁数</div></div>
        <div class="report-cell"><div class="num">${s.rerouteEvents}</div><div class="lbl">动态改道次数</div></div>
        <div class="report-cell"><div class="num">${s.nodesIsolated}</div><div class="lbl">节点隔离次数</div></div>
        <div class="report-cell"><div class="num">${s.towersLost}</div><div class="lbl">损失设备</div></div>
        <div class="report-cell"><div class="num">${Math.round(s.damageToEnemies)}</div><div class="lbl">总输出伤害</div></div>
        <div class="report-cell"><div class="num">${Math.round(s.healingDone)}</div><div class="lbl">总修复生命</div></div>
        <div class="report-cell"><div class="num">${Math.round(s.computeEarned)}</div><div class="lbl">回收算力</div></div>
        <div class="report-cell"><div class="num">${Math.round(s.intelEarned)}</div><div class="lbl">获取情报</div></div>
      </div>
      <div style="margin:0.6rem 0 1rem;"><div style="font-size:0.85em;color:var(--text-dim);margin-bottom:0.35rem;">威胁处置明细：</div><div class="threat-pills">${killRows}</div></div>
      <div style="display:flex;justify-content:flex-end;gap:0.7rem;">
        <button id="rep-menu">返回关卡选择</button>
        <button class="primary" id="rep-restart">重开本图</button>
      </div>
    `;
    showModal(`事件报告 // ${engine.map.name}`, '', html);
    el('rep-menu').addEventListener('click', () => { closeModal(); callbacks.onReturnMenu(); });
    el('rep-restart').addEventListener('click', () => { closeModal(); callbacks.onRestartMap(); });
  }

  const activeToasts = [];
  function showToast(text, level = 'info', simManaged = false) {
    const bar = el('toast-bar');
    // Deduplicate identical consecutive toast and cap at 2 visible toasts!
    if (activeToasts.length > 0 && activeToasts[activeToasts.length - 1].text === text) {
      activeToasts[activeToasts.length - 1].life = 2.6;
      return;
    }
    while (activeToasts.length >= 2) {
      const oldest = activeToasts.shift();
      oldest.el.remove();
    }
    const div = document.createElement('div');
    div.className = `toast ${level}`;
    div.textContent = text;
    bar.appendChild(div);
    const entry = { el: div, text, life: 2.6, simManaged };
    activeToasts.push(entry);
    if (!simManaged) {
      setTimeout(() => {
        const idx = activeToasts.indexOf(entry);
        if (idx >= 0) activeToasts.splice(idx, 1);
        div.remove();
      }, 2800);
    }
  }
  function clearToasts() {
    while (activeToasts.length > 0) activeToasts.pop().el.remove();
    el('toast-bar').innerHTML = '';
  }
  function tickToasts(dt) {
    for (let i = activeToasts.length - 1; i >= 0; i--) {
      if (!activeToasts[i].simManaged) continue;
      activeToasts[i].life -= dt;
      if (activeToasts[i].life <= 0) {
        activeToasts[i].el.remove();
        activeToasts.splice(i, 1);
      }
    }
  }

  function spawnFloatText(screenX, screenY, text, color = '#fde68a') {
    const layer = el('float-layer');
    const d = document.createElement('div');
    d.className = 'float-num';
    d.style.left = `${screenX}px`;
    d.style.top = `${screenY}px`;
    d.style.color = color;
    d.textContent = text;
    layer.appendChild(d);
    const start = performance.now();
    const anim = () => {
      const p = (performance.now() - start) / 850;
      if (p >= 1) { d.remove(); return; }
      d.style.top = `${screenY - p * 36}px`;
      d.style.opacity = String(1 - p);
      requestAnimationFrame(anim);
    };
    requestAnimationFrame(anim);
  }

  // Update live Forecast panel grouped by Entry!
  let lastForecastKey = '';
  function updateForecast(engine) {
    const nextIdx = engine.waveActive ? engine.waveIndex : engine.waveIndex + 1;
    const wave = engine.map.waves[Math.min(nextIdx, engine.map.waves.length - 1)];
    if (!wave) return;
    const fk = `${engine.mapId}_${nextIdx}_${engine.waveActive ? 1 : 0}_${engine.routeVersion}`;
    if (fk === lastForecastKey) return;
    lastForecastKey = fk;

    el('forecast-wave-tag').textContent = `${engine.waveActive ? '当前' : '即将来袭'} · 第 ${wave.num} 波${wave.surge ? ' [洪峰]' : ''}`;
    const byEntry = {};
    for (const en of engine.map.entries) byEntry[en.id] = {};
    for (const grp of wave.groups) {
      byEntry[grp.entry][grp.type] = (byEntry[grp.entry][grp.type] || 0) + grp.count;
    }

    el('forecast-body').innerHTML = engine.map.entries.map((en) => {
      const list = Object.entries(byEntry[en.id]);
      const pills = list.length
        ? list.map(([type, cnt]) => {
            const b = BOSS_DEFS[type];
            const d = b || ENEMY_DEFS[type];
            return `<span class="threat-pill${b ? ' boss' : ''}">${d.name} ×${cnt}</span>`;
          }).join('')
        : `<span style="color:var(--text-dim);font-size:0.78em;">无直接来袭</span>`;
      const routeExit = engine.entryRoutes[en.id]?.exitId || '?';
      return `<div class="forecast-entry" style="border-left-color:${en.color};">
        <div class="forecast-entry-hdr">
          <span style="color:${en.color};">${en.id} ${en.name}</span>
          <span class="mono" style="color:var(--text-dim);">→ ${routeExit}</span>
        </div>
        <div class="threat-pills">${pills}</div>
      </div>`;
    }).join('') + `<div style="font-size:0.76em;color:var(--text-dim);margin-top:0.25rem;">${wave.title}</div>`
      + (engine.waveIndex < 0 && engine.map.tacticsTip
          ? `<div style="font-size:0.74em;color:#7dd3fc;margin-top:0.35rem;padding-top:0.32rem;border-top:1px solid rgba(56,189,248,0.2);line-height:1.4;">布防提示：${engine.map.tacticsTip}</div>`
          : '');
  }

  // Update right Inspector panel
  let lastInspKey = '';
  let lastLogKey = '';
  function updateInspector(engine, sel) {
    const panel = el('inspector-panel');
    if (!sel) {
      panel.classList.add('hidden');
      lastInspKey = '';
      return;
    }
    panel.classList.remove('hidden');

    if (sel.type === 'tower') {
      const t = engine.towers.find((x) => x.id === sel.id && !x.dead);
      if (!t) { panel.classList.add('hidden'); lastInspKey = ''; return; }
      const def = TOWER_DEFS[t.kind];
      const key = `T_${t.id}_${t.level}_${t.branch}_${Math.round(t.hp)}_${Math.round(t.shield)}_${Math.ceil(t.encryptTimer * 2)}_${Math.floor(t.skillCd * 2)}_${Math.floor(engine.compute)}_${Math.floor(engine.intel)}_${t.blockedIds.length}`;
      if (key === lastInspKey) return;
      lastInspKey = key;

      const hpPct = Math.max(0, Math.min(100, (t.hp / t.maxHp) * 100));
      const badges = [];
      if (t.encryptTimer > 0) badges.push(`<span class="status-badge status-encrypted">已加密 (${t.encryptTimer.toFixed(1)}s)</span>`);
      if (t.shield > 0) badges.push(`<span class="status-badge status-shield">护盾 ${Math.round(t.shield)}</span>`);
      if (t.blockCap > 0) badges.push(`<span class="status-badge status-revealed">阻挡 ${t.blockedIds.length}/${t.blockCap}</span>`);
      if (t.onNode) badges.push(`<span class="status-badge status-slowed">正在隔离节点${t.kind === 'firewall' ? ' · 双弧' : ''}</span>`);
      if (t.kind === 'interceptor') badges.push(`<span class="status-badge status-shield">扇区 ${t.arcDeg || 112}° · 对空/对地</span>`);
      if (t.kind === 'sandbox') badges.push(`<span class="status-badge status-revealed">检测显形 · 仅对地</span>`);
      if (t.armor > 0) badges.push(`<span class="status-badge status-shield">护甲 -${t.armor}</span>`);

      let actions = '';
      if (def.skill) {
        const disabled = t.encryptTimer > 0 || t.skillCd > 0;
        const suffix = t.encryptTimer > 0 ? '（已加密停机）' : (t.skillCd > 0 ? ` (${t.skillCd.toFixed(1)}s)` : '');
        actions += `<button class="primary" data-insp-skill="${t.id}" ${disabled ? 'disabled' : ''}>主动技能：${def.skill.name}${suffix}</button>`;
      }
      if (t.level < 2) {
        if (def.branches) {
          actions += `<div style="font-size:0.78em;color:var(--accent-amber);margin-top:0.2rem;">选择 2 级专属分支（二选一）：</div>`;
          for (const br of Object.values(def.branches)) {
            const ok = engine.compute >= br.computeCost && engine.intel >= br.intelCost;
            actions += `<button class="branch-card" data-insp-branch="${br.id}" data-tid="${t.id}" ${ok ? '' : 'disabled'}>
              <div class="branch-hdr"><span>${br.name}</span><span class="mono"><span class="cost-compute">${br.computeCost}</span> / <span class="cost-intel">${br.intelCost}</span></span></div>
              <div class="branch-desc">${br.desc}</div>
            </button>`;
          }
        } else {
          const ok = engine.compute >= def.upgradeCost;
          actions += `<button class="amber" data-insp-up="${t.id}" ${ok ? '' : 'disabled'}>升级 Lv2 (算力 ${def.upgradeCost})</button>`;
        }
      }
      const refund = Math.round(t.spentCompute * SELL_REFUND_RATE);
      actions += `<button class="danger" data-insp-sell="${t.id}">撤下设备 (+${refund} 算力)</button>`;

      panel.innerHTML = `
        <div class="insp-header">
          <div class="insp-icon">${UNIT_ICONS[t.kind]}</div>
          <div><div class="insp-name">${t.name}</div><div class="insp-sub">Lv${t.level} · ${def.role}</div></div>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:0.8em;"><span style="color:var(--text-dim);">耐久</span><span class="mono">${Math.round(t.hp)} / ${t.maxHp}</span></div>
        <div class="insp-hp-bar"><div class="insp-hp-fill" style="width:${hpPct}%"></div></div>
        <div class="status-badges">${badges.join('')}</div>
        <div class="insp-stats">
          <div class="insp-stat"><span>伤害</span><span class="mono">${t.dmg || '-'}</span></div>
          <div class="insp-stat"><span>射程</span><span class="mono">${t.range.toFixed(1)}格</span></div>
          <div class="insp-stat"><span>攻速</span><span class="mono">${t.attackRate ? `${t.attackRate.toFixed(2)}/s` : '-'}</span></div>
          <div class="insp-stat"><span>${t.healRate ? '治疗' : '消灭'}</span><span class="mono">${t.healRate ? `${t.healRate}/s` : t.kills}</span></div>
        </div>
        <div class="insp-desc">${t.branch ? def.branches[t.branch].desc : (t.level >= 2 ? def.lv2Summary : def.summary)}</div>
        <div class="insp-actions">${actions}</div>
      `;

      panel.querySelector('[data-insp-skill]')?.addEventListener('click', () => callbacks.onCastSkill(t.id));
      panel.querySelector('[data-insp-up]')?.addEventListener('click', () => callbacks.onUpgradeTower(t.id, null));
      panel.querySelectorAll('[data-insp-branch]').forEach((b) => {
        b.addEventListener('click', () => callbacks.onUpgradeTower(t.id, b.dataset.inspBranch));
      });
      panel.querySelector('[data-insp-sell]')?.addEventListener('click', () => callbacks.onSellTower(t.id));
    } else if (sel.type === 'enemy') {
      const e = engine.enemies.find((x) => x.id === sel.id && !x.dead);
      if (!e) { panel.classList.add('hidden'); lastInspKey = ''; return; }
      const def = BOSS_DEFS[e.type] || ENEMY_DEFS[e.type];
      const onLeg = !e.flying && engine.isTileLegacy(Math.round(e.gx), Math.round(e.gy));
      const key = `E_${e.id}_${e.exitId}_${Math.round(e.hp)}_${Math.round(e.shield)}_${e.revealed}_${e.bossPhase}_${Math.round((e.armorPct || 0) * 100)}_${onLeg ? 1 : 0}_${e.snaredTimer > 0 ? 1 : 0}_${e.vulnTimer > 0 ? 1 : 0}_${e.slowTimer > 0 ? 1 : 0}_${e.suppressedTimer > 0 ? 1 : 0}`;
      if (key === lastInspKey) return;
      lastInspKey = key;
      const pct = Math.max(0, Math.min(100, (e.hp / e.maxHp) * 100));
      panel.innerHTML = `
        <div class="insp-header"><div><div class="insp-name" style="color:#fda4af;">${e.name}${e.isBoss ? ` · 第 ${e.bossPhase} 阶段` : ''}</div><div class="insp-sub">${def.tag || def.title} · 入口 ${e.entryId} → ${e.exitId}</div></div></div>
        <div style="display:flex;justify-content:space-between;font-size:0.8em;"><span>生命</span><span class="mono">${Math.round(e.hp)}/${e.maxHp}${e.shield > 0 ? ` (+${Math.round(e.shield)}盾)` : ''}</span></div>
        <div class="insp-hp-bar"><div class="insp-hp-fill" style="width:${pct}%;background:#ef4444;"></div></div>
        <div class="insp-stats">
          <div class="insp-stat"><span>移速</span><span class="mono">${e.speed.toFixed(2)}</span></div>
          <div class="insp-stat"><span>核心伤害</span><span class="mono">${e.coreDmg}</span></div>
          <div class="insp-stat"><span>阻挡占位</span><span class="mono">${e.flying ? '飞行' : e.blockCost}</span></div>
          <div class="insp-stat"><span>攻击</span><span class="mono">${e.dmg || '-'}</span></div>
        </div>
        <div class="status-badges">
          ${!e.revealed ? '<span class="status-badge status-encrypted">伪装/潜伏中</span>' : ''}
          ${e.armorPct > 0 ? `<span class="status-badge status-shield">护甲 ${Math.round(e.armorPct * 100)}%</span>` : ''}
          ${e.shield > 0 ? `<span class="status-badge status-shield">护盾 ${Math.round(e.shield)}</span>` : ''}
          ${onLeg ? '<span class="status-badge status-slowed">旧协议降速</span>' : ''}
          ${e.slowTimer > 0 ? '<span class="status-badge status-slowed">降速</span>' : ''}
          ${e.snaredTimer > 0 ? '<span class="status-badge status-slowed">禁锢中</span>' : ''}
          ${e.vulnTimer > 0 ? '<span class="status-badge status-encrypted">追踪易伤+35%</span>' : ''}
          ${e.suppressedTimer > 0 ? '<span class="status-badge status-revealed">压制降速</span>' : ''}
        </div>
        <div class="insp-desc">${def.summary}</div>
      `;
    } else if (sel.type === 'node') {
      const ns = engine.nodeStates.get(sel.key);
      if (!ns) { panel.classList.add('hidden'); lastInspKey = ''; return; }
      const meta = engine.map.nodes.find((n) => n.id === ns.id);
      const key = `N_${ns.id}_${ns.isolated}_${Math.ceil(ns.cooldown)}_${Math.floor(ns.intelTimer * 2)}_${engine.routeVersion}`;
      if (key === lastInspKey) return;
      lastInspKey = key;
      let predictHtml = '';
      if (!ns.isolated) {
        const prev = engine.previewPlacement('airgap', ns.x, ns.y, false);
        if (prev.ok && prev.changedEntries?.length) {
          predictHtml = `<div class="status-badge status-revealed" style="margin-bottom:0.45rem;">若现在隔离：${prev.changedEntries.map((id) => `入口${id}→${prev.previewRoutes[id].exitId}`).join(' / ')}</div>`;
        } else if (!prev.ok && (prev.blockedEntries?.length || prev.blockedEnemies?.length)) {
          predictHtml = `<div class="status-badge status-encrypted" style="margin-bottom:0.45rem;">${prev.reason}</div>`;
        }
      } else if (ns.sourceType === 'tower') {
        const pct = Math.min(100, Math.round((ns.intelTimer / 4.2) * 100));
        predictHtml = `<div class="status-badge status-slowed" style="margin-bottom:0.45rem;">交战守点提取情报：${pct}%</div>`;
      } else if (ns.sourceType === 'isolator') {
        predictHtml = `<div class="status-badge status-slowed" style="margin-bottom:0.45rem;">应急隔离器（不产情报）</div>`;
      }
      panel.innerHTML = `
        <div class="insp-header"><div><div class="insp-name" style="color:#34d399;">交换节点 ${ns.id} · ${ns.name}</div><div class="insp-sub">${ns.isolated ? '当前状态：已隔离（道路截断）' : (ns.cooldown > 0 ? `冷却中 (${ns.cooldown.toFixed(1)}s)` : '当前状态：旁路直通')}</div></div></div>
        ${predictHtml}
        <div class="insp-desc">${meta?.desc || ''}</div>
        ${!ns.isolated ? '<div style="font-size:0.78em;color:var(--accent-amber);">提示：将【网闸】、【防火墙】或【应急隔离器】拖至此节点即可隔离改道。</div>' : ''}
      `;
    } else if (sel.type === 'tile') {
      const ch = engine.getTileChar(sel.gx, sel.gy);
      const tKey = ch === 'O' ? 'legacy' : (ch === 'P' ? 'platform' : (ch === 'X' || ch === 'W' || ch === 'G' ? 'obstacle' : (ch === 'A' || ch === 'B' || ch === 'C' ? 'entry' : (ch === 'E' || ch === 'x' || ch === 'y' ? 'exit' : 'link'))));
      const tr = TERRAIN_TYPES[tKey];
      const activeTmp = engine.tempLinks.find((tl) => tl.tiles.includes(`${sel.gx},${sel.gy}`));
      const key = `TILE_${sel.gx}_${sel.gy}_${activeTmp?.id || ''}_${Math.ceil(activeTmp?.timer || 0)}`;
      if (key === lastInspKey) return;
      lastInspKey = key;
      let extra = '';
      if (ch === 'W') extra = '<p class="insp-desc" style="color:#38bdf8;">地形特征：公网流（不可通行、不可部署，飞行单位可越过）。</p>';
      else if (ch === 'G') extra = '<p class="insp-desc" style="color:#fda4af;">地形特征：中央气隙（物理隔断深井，不可通行、不可部署）。</p>';
      if (activeTmp) {
        const lbl = activeTmp.kind === 'downgrade' ? '协议降级生效中' : (activeTmp.kind === 'blackhole' ? '路由黑洞封锁' : '运维环被锁死');
        extra += `<div class="status-badge status-slowed" style="margin-bottom:0.4rem;">${lbl} (${activeTmp.timer.toFixed(1)}s)</div>`;
      }
      panel.innerHTML = `
        <div class="insp-header"><div><div class="insp-name" style="color:${tr.color};">${tr.name} (${sel.gx},${sel.gy})</div><div class="insp-sub">${tr.short}</div></div></div>
        <div class="insp-desc">${tr.desc}</div>
        ${extra}
      `;
    }
  }

  function sync(engine, state) {
    // Menu visibility
    const inMenu = state.screen === 'menu';
    const inDemo = state.screen === 'demo';
    el('menu-overlay').classList.toggle('hidden', !inMenu);
    el('hud-top').style.opacity = inMenu ? '0' : '1';
    el('hud-top').style.pointerEvents = inMenu ? 'none' : 'auto';
    el('hud-bottom').classList.toggle('hidden', inMenu);
    el('log-box').classList.toggle('hidden', inMenu || inDemo);
    el('demo-overlay').classList.toggle('hidden', !inDemo);
    el('aim-banner').classList.toggle('hidden', !state.aimingInterceptor);

    if (inMenu) {
      el('forecast-panel').classList.add('hidden');
      el('inspector-panel').classList.add('hidden');
      return;
    }

    el('hud-compute').textContent = Math.floor(engine.compute);
    el('hud-intel').textContent = Math.floor(engine.intel);
    el('hud-core').textContent = `${engine.coreHp}/${engine.coreMaxHp}`;
    const corePct = (engine.coreHp / engine.coreMaxHp) * 100;
    el('hud-core-fill').style.width = `${Math.max(0, corePct)}%`;
    el('hud-core-fill').classList.toggle('danger', corePct <= 35);
    el('hud-core-chip').classList.toggle('low', corePct <= 35);
    el('hud-wave').textContent = `${Math.max(0, engine.waveIndex + 1)}/${engine.map.totalWaves}`;

    const nwBtn = el('btn-next-wave');
    if (engine.mode === 'demo' || engine.waveActive || engine.waveIndex + 1 >= engine.map.waves.length) {
      nwBtn.disabled = true;
      nwBtn.textContent = engine.waveActive ? '交战中' : (engine.mode === 'demo' ? '演示中' : '最终波');
    } else {
      nwBtn.disabled = false;
      nwBtn.textContent = `发起波次 (${Math.ceil(engine.nextWaveTimer)}s)`;
    }

    el('btn-speed-1').classList.toggle('active', engine.speed === 1);
    el('btn-speed-2').classList.toggle('active', engine.speed === 2);
    el('btn-pause').classList.toggle('active', engine.paused);
    el('btn-pause').textContent = engine.paused ? '继续' : '暂停';
    el('btn-mute').textContent = state.muted ? '已静音' : '静音';
    el('btn-mute').classList.toggle('danger', state.muted);

    // Update deck affordability & cooldown overlays
    document.querySelectorAll('.unit-card').forEach((card) => {
      const k = card.dataset.kind;
      const isItem = card.dataset.isItem === '1';
      let disabled = false;
      if (isItem) {
        const d = ITEM_DEFS[k];
        const cd = engine.itemCooldowns[k] || 0;
        const mask = el(`cd-${k}`);
        if (cd > 0) {
          mask.classList.remove('hidden');
          mask.textContent = `${cd.toFixed(1)}s`;
          disabled = true;
        } else {
          mask.classList.add('hidden');
        }
        if ((d.costType === 'intel' && engine.intel < d.cost) || (d.costType === 'compute' && engine.compute < d.cost)) {
          disabled = true;
        }
      } else {
        const td = TOWER_DEFS[k];
        if (engine.compute < td.cost || (td.placement === 'node' && engine.intel < (td.nodeIntelCost || 0))) disabled = true;
      }
      card.classList.toggle('disabled', disabled);
      card.classList.toggle('selected', state.dragState?.kind === k && state.dragState?.isItem === isItem);
    });

    // Update Forecast, Inspector, Log, Boss bar, Drag tooltip
    if (!el('forecast-panel').classList.contains('hidden')) updateForecast(engine);
    updateInspector(engine, state.selected);

    const boss = engine.enemies.find((e) => e.isBoss && !e.dead);
    const bossBar = el('boss-bar');
    if (boss && !inMenu) {
      bossBar.classList.remove('hidden');
      const bdef = BOSS_DEFS[boss.type];
      const phaseNames = boss.type === 'zheying'
        ? { 1: '潜伏 · 隐身', 2: '提权 · 护甲', 3: '破坏 · 锁环' }
        : (boss.type === 'mirage' ? { 1: '伪路由', 2: '路由风暴' } : { 1: '洪峰冲阵', 2: '蜂群分裂', 3: '狂潮过载' });
      el('boss-name').textContent = `首领 · ${boss.name}（${bdef.title}） · ${Math.round(boss.hp)}/${boss.maxHp}`;
      el('boss-phase').textContent = phaseNames[boss.bossPhase] || `阶段 ${boss.bossPhase}`;
      el('boss-fill').style.width = `${Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100))}%`;
    } else {
      bossBar.classList.add('hidden');
    }

    const dt = el('drag-tooltip');
    const modalOpen = !el('modal-backdrop').classList.contains('hidden');
    if (state.screen === 'playing' && state.dragState && state.pointerPos && !state.aimingInterceptor && !modalOpen) {
      const ds = state.dragState;
      const def = ds.isItem ? ITEM_DEFS[ds.kind] : TOWER_DEFS[ds.kind];
      dt.classList.remove('hidden', 'ok', 'bad');
      dt.style.left = `${state.pointerPos.x}px`;
      dt.style.top = `${state.pointerPos.y}px`;
      if (ds.preview) {
        if (ds.preview.ok) {
          dt.classList.add('ok');
          const intelTxt = ds.preview.intelCost > 0 ? ` · 情报${ds.preview.intelCost}` : '';
          const chg = ds.preview.changedEntries?.length
            ? ` · 改道：${ds.preview.changedEntries.map((id) => {
                const ex = engine.map.exits.length > 1 ? ds.preview.previewRoutes?.[id]?.exitId : null;
                return ex ? `入口${id}→${ex}` : `入口${id}`;
              }).join('、')}`
            : '';
          dt.textContent = `${def.name} · 可投放${intelTxt}${chg}`;
        } else {
          dt.classList.add('bad');
          dt.textContent = ds.preview.reason || '不可投放';
        }
      } else {
        dt.textContent = `${def.name} (${ds.isItem ? def.targetLabel : def.placementLabel})`;
      }
    } else {
      dt.classList.add('hidden');
    }

    const logKey = engine.recentLogs.slice(0, 4).map((l) => `${l.time.toFixed(2)}:${l.level}:${l.text}`).join('|');
    if (logKey !== lastLogKey) {
      lastLogKey = logKey;
      el('log-box').innerHTML = engine.recentLogs
        .slice(0, 4)
        .map((l) => `<div class="log-line ${l.level}">${l.text}</div>`)
        .join('');
    }
  }

  function updateDemoOverlay({ title, subtitle, progress, cursorX, cursorY, cursorVisible, dragLabel, clickPulse }) {
    el('demo-badge').textContent = title || '实战演示';
    el('demo-subtitle').textContent = subtitle || '';
    el('demo-progress-fill').style.width = `${Math.max(0, Math.min(100, progress * 100))}%`;
    const cur = el('virtual-cursor');
    const ghost = el('virtual-cursor-drag-ghost');
    if (cursorVisible) {
      cur.classList.remove('hidden');
      cur.style.left = `${cursorX}px`;
      cur.style.top = `${cursorY}px`;
      if (dragLabel) {
        ghost.classList.remove('hidden');
        ghost.style.left = `${cursorX}px`;
        ghost.style.top = `${cursorY}px`;
        ghost.textContent = dragLabel;
      } else {
        ghost.classList.add('hidden');
      }
      if (clickPulse) {
        const rip = el('cursor-ripple');
        rip.style.left = `${cursorX}px`;
        rip.style.top = `${cursorY}px`;
        rip.classList.remove('show');
        void rip.offsetWidth;
        rip.classList.add('show');
      }
    } else {
      cur.classList.add('hidden');
      ghost.classList.add('hidden');
    }
  }

  function getCardCenter(kind) {
    const c = document.querySelector(`.unit-card[data-kind="${kind}"]`);
    if (!c) return { x: window.innerWidth * 0.5, y: window.innerHeight - 60 };
    const r = c.getBoundingClientRect();
    return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
  }

  function getButtonCenter(selector) {
    const b = document.querySelector(selector);
    if (!b) return { x: window.innerWidth * 0.85, y: window.innerHeight * 0.4 };
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
  }

  return {
    sync,
    showToast,
    clearToasts,
    tickToasts,
    spawnFloatText,
    openEventReport,
    openCodex,
    closeModal,
    updateDemoOverlay,
    getCardCenter,
    getButtonCenter,
    setForecastVisible(vis) {
      el('forecast-panel').classList.toggle('hidden', !vis);
      el('btn-forecast').classList.toggle('active', vis);
    },
  };
}
