// 界面：守护进程操作系统的各个面板（菜单、关卡选择、战斗 HUD、图鉴、说明、设置、事件报告）。
import {
  TOWERS, TOWER_ORDER, towerStats, ENEMIES, ENEMY_ORDER, BOSSES, ITEMS, ITEM_ORDER, MAPS,
  TERRAIN_INFO, STATUS_INFO, CELL, ENTRANCE_COLORS, EXIT_COLORS, REFUND, INTEL_HOLD_TIME,
} from './data.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtTime = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const enemyName = (t) => (ENEMIES[t] || BOSSES[t]).name;
const costHtml = (c) => `${c.compute ? `<span class="c-compute">◈${c.compute}</span>` : ''}${c.intel ? `<span class="c-intel">❖${c.intel}</span>` : ''}`;
const GROUPS = [['阻挡', ['firewall', 'honeypot']], ['隔离', ['gatekeeper']], ['远程', ['interceptor']], ['检测', ['sandbox']], ['支援', ['repair']]];

export class UI {
  constructor(app) {
    this.app = app;
    this.icons = {};
    this.sel = null;
    this.selKey = '';
    this.logs = [];
    this.cache = {};
    this.floodWaves = {};
    this.lastFc = '';
    this.codexTab = 'towers';
    this.codexSel = 'firewall';
    this.stack = [];
    this.toasts = [];
    this.bannerT = 0;
  }

  setIcons(icons) { this.icons = icons; }
  ico(key) { return this.icons[key] || ''; }

  // ------------------------------------------------------------ 界面切换
  show(name, push = true) {
    const screens = ['menu', 'levels', 'demos', 'codex', 'help', 'settings', 'pause', 'result'];
    for (const s of screens) $(s).classList.toggle('hidden', s !== name);
    if (push && name && name !== 'result') {
      const i = this.stack.indexOf(name);
      if (i >= 0) this.stack.splice(i);
      this.stack.push(name);
    }
    this.screen = name;
    this.app.onScreen(name);
  }

  back() {
    this.stack.pop();
    const prev = this.stack[this.stack.length - 1] || (this.app.mode === 'battle' ? 'pause' : 'menu');
    this.show(prev, false);
  }

  showHud(on) { $('hud').classList.toggle('hidden', !on); }

  // 顶栏左侧的关卡名（演示时附带“演示”标记）
  setLevelInfo(map, demo = false) {
    const name = map ? map.name : '', kind = map ? map.kind : '';
    $('tb-level-name').textContent = demo ? `实战演示 · ${name}` : name;
    $('tb-level-kind').textContent = demo ? '自动演出' : kind;
  }

  // ------------------------------------------------------------ 部署栏
  buildDeployBar() {
    const bar = $('deploybar');
    let html = '';
    for (const [label, types] of GROUPS) {
      html += `<div class="grp"><div class="grp-label">${label}</div><div class="grp-cards">`;
      for (const t of types) html += this._cardHtml(t, false);
      html += '</div></div>';
    }
    html += '<div class="sep"></div><div class="grp"><div class="grp-label">道具</div><div class="grp-cards">';
    for (const k of ITEM_ORDER) html += this._cardHtml(k, true);
    html += '</div></div>';
    bar.innerHTML = html;
    for (const el of bar.querySelectorAll('.card')) {
      const type = el.dataset.type;
      el.addEventListener('pointerdown', (e) => { if (e.button === 0) { e.preventDefault(); this.app.cardDown(type, e.clientX, e.clientY); } });
      el.addEventListener('mouseenter', () => this.app.audio.play('hover'));
    }
    this.cards = {};
    for (const el of bar.querySelectorAll('.card')) this.cards[el.dataset.type] = el;
  }

  _cardHtml(type, item) {
    const def = item ? ITEMS[type] : TOWERS[type];
    const cost = item ? (def.res === 'intel' ? `<span class="c-intel">❖${def.cost}</span>` : `<span class="c-compute">◈${def.cost}</span>`) : costHtml(def.cost);
    const role = item ? def.place : def.role;
    return `<div class="card${item ? ' item' : ''}" data-type="${type}" title="${esc(def.name)}：${esc(def.desc)}">
      <span class="key">${def.hotkey}</span><img src="${this.ico(type)}" draggable="false" alt="">
      <div class="cname">${def.name}</div><div class="crole">${role}</div><div class="ccost">${cost}</div><div class="cd hidden"></div></div>`;
  }

  cardRect(type) {
    const el = this.cards && this.cards[type];
    if (!el) return { x: 0, y: 0, w: 0, h: 0 };
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  }

  // ------------------------------------------------------------ 关卡 / 演示卡片
  buildLevelCards() {
    const box = $('level-cards');
    box.innerHTML = '';
    for (const m of MAPS) {
      const el = document.createElement('div');
      el.className = 'lvcard panel';
      const stars = m.id === 'intranet' ? '★☆☆' : (m.id === 'backbone' ? '★★☆' : '★★★');
      el.innerHTML = `<canvas width="570" height="390"></canvas>
        <div class="lv-top"><h3>${m.name}</h3><span class="lv-kind">${m.kind}</span></div>
        <div class="lv-meta"><span>波次 <b>${m.waves.length}</b></span><span>入口 <b>${Object.keys(m.entrances).join(' / ')}</b></span><span>出口 <b>${Object.keys(m.exits).join(' / ')}</b></span><span>难度 <b>${stars}</b></span></div>
        <div class="lv-brief">${m.brief}</div><div class="lv-design">${m.design}</div>
        <button class="btn primary">启动防御</button>`;
      el.addEventListener('click', () => this.app.startLevel(m.id));
      el.addEventListener('mouseenter', () => this.app.audio.play('hover'));
      box.appendChild(el);
      this._drawMini(el.querySelector('canvas'), m);
    }
  }

  _drawMini(cv, m) {
    const g = cv.getContext('2d');
    const W = cv.width, H = cv.height, cols = m.layout[0].length, rows = m.layout.length;
    const s = Math.min(W / cols, H / rows), ox = (W - s * cols) / 2, oy = (H - s * rows) / 2;
    const th = m.theme === 'corp' ? ['#17324e', '#2f6a9c'] : (m.theme === 'backbone' ? ['#241c4c', '#5a46a8'] : ['#14382f', '#2c7a62']);
    g.fillStyle = '#04090f'; g.fillRect(0, 0, W, H);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const ch = m.layout[r][c];
      const x = ox + c * s, y = oy + r * s;
      let fill = null;
      if (ch === '-') fill = th[0];
      else if (ch === 'o') fill = '#7a5230';
      else if (ch === 'P') fill = th[1];
      else if (ch === '#') fill = '#3a4654';
      else if (ch === '~') fill = 'rgba(255,138,61,0.28)';
      else if (ch === '=') fill = 'rgba(255,64,48,0.12)';
      else if (ch >= '1' && ch <= '9') fill = '#e6f4ff';
      else if ('ABC'.includes(ch)) fill = ENTRANCE_COLORS[ch];
      else if ('XY'.includes(ch)) fill = EXIT_COLORS[ch];
      if (!fill) continue;
      g.fillStyle = fill;
      const pad = ch === 'P' ? s * 0.14 : (ch === '-' || ch === 'o' ? 0 : s * 0.08);
      g.fillRect(x + pad, y + pad, s - pad * 2, s - pad * 2);
      if (ch >= '1' && ch <= '9') { g.strokeStyle = '#ffb347'; g.lineWidth = 3; g.strokeRect(x + 3, y + 3, s - 6, s - 6); }
      if ('ABCXY'.includes(ch)) {
        g.fillStyle = '#04121e'; g.font = `800 ${s * 0.62}px Consolas, monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(ch, x + s / 2, y + s / 2 + 1);
      }
    }
    g.strokeStyle = 'rgba(255,255,255,0.05)'; g.lineWidth = 1;
    for (let c = 0; c <= cols; c++) { g.beginPath(); g.moveTo(ox + c * s, oy); g.lineTo(ox + c * s, oy + rows * s); g.stroke(); }
    for (let r = 0; r <= rows; r++) { g.beginPath(); g.moveTo(ox, oy + r * s); g.lineTo(ox + cols * s, oy + r * s); g.stroke(); }
  }

  buildDemoCards() {
    const box = $('demo-cards');
    box.innerHTML = '';
    for (const d of this.app.demo.list) {
      const el = document.createElement('div');
      el.className = 'dmcard panel';
      el.innerHTML = `<div class="dm-no">DEMO ${d.no} · ${d.mapName}</div><h3>${d.title}</h3><p>${d.desc}</p>
        <div class="dm-meta">时长约 ${d.duration} 秒 · 1 倍速实时演出 · 随时可退出</div><button class="btn primary">观看演示</button>`;
      el.addEventListener('click', () => this.app.startDemo(d.id));
      box.appendChild(el);
    }
  }

  // ------------------------------------------------------------ 图鉴
  buildCodex() {
    const tabs = [['towers', '设备手册'], ['enemies', '威胁档案'], ['items', '道具'], ['status', '状态'], ['terrain', '地形'], ['ops', '操作']];
    $('codex-tabs').innerHTML = tabs.map(([k, n]) => `<button class="btn${k === this.codexTab ? ' on' : ''}" data-tab="${k}">${n}</button>`).join('');
    for (const b of $('codex-tabs').querySelectorAll('.btn')) b.addEventListener('click', () => { this.codexTab = b.dataset.tab; this.app.audio.play('click'); this.buildCodex(); });
    let keys = [];
    if (this.codexTab === 'towers') keys = TOWER_ORDER;
    else if (this.codexTab === 'enemies') keys = [...ENEMY_ORDER, 'wankui', 'mirage', 'zheying'];
    else if (this.codexTab === 'items') keys = ITEM_ORDER;
    else if (this.codexTab === 'status') keys = STATUS_INFO.map((s) => s.key);
    else if (this.codexTab === 'terrain') keys = ['link', 'old', 'platform', 'node', 'entrance', 'exit', 'facility', 'flow', 'gap'];
    else keys = ['camera', 'deploy', 'hotkeys', 'rules'];
    if (!keys.includes(this.codexSel)) this.codexSel = keys[0];
    $('codex-list').innerHTML = keys.map((k) => {
      const nm = this._codexName(k);
      const ic = this.ico(k) || this.ico(k + 'A');
      return `<div class="cx-item${k === this.codexSel ? ' on' : ''}" data-k="${k}">${ic ? `<img src="${ic}" alt="">` : ''}<span>${nm}</span></div>`;
    }).join('');
    for (const el of $('codex-list').querySelectorAll('.cx-item')) el.addEventListener('click', () => { this.codexSel = el.dataset.k; this.app.audio.play('click'); this.buildCodex(); });
    $('codex-detail').innerHTML = this._codexDetail(this.codexSel);
  }

  _codexName(k) {
    if (TOWERS[k]) return TOWERS[k].name;
    if (ENEMIES[k] || BOSSES[k]) return (ENEMIES[k] || BOSSES[k]).name;
    if (ITEMS[k]) return ITEMS[k].name;
    const st = STATUS_INFO.find((s) => s.key === k); if (st) return st.name;
    const tm = { link: CELL.LINK, old: CELL.OLD, platform: CELL.PLATFORM, node: CELL.NODE, entrance: CELL.ENTRANCE, exit: CELL.EXIT, facility: CELL.FACILITY, flow: CELL.FLOW, gap: CELL.GAP }[k];
    if (tm != null) return TERRAIN_INFO[tm].name;
    return { camera: '镜头', deploy: '部署与升级', hotkeys: '快捷键', rules: '规则速览' }[k] || k;
  }

  _statsRows(rows) { return `<div class="cx-grid">${rows.map(([a, b]) => `<div><span>${a}</span><span>${b}</span></div>`).join('')}</div>`; }

  _codexDetail(k) {
    if (TOWERS[k]) {
      const d = TOWERS[k];
      const s1 = towerStats(k, 1, null), s2 = towerStats(k, 2, 'A');
      const rows = [];
      rows.push(['部署位置', d.placeName]);
      rows.push(['造价', `${d.cost.compute} 算力${d.cost.intel ? ` + ${d.cost.intel} 情报` : ''}${d.nodeIntel ? `（部署在节点上另需 ${d.nodeIntel} 情报）` : ''}`]);
      rows.push(['耐久', `${s1.maxHp} → ${s2.maxHp}`]);
      if (s1.block) rows.push(['阻挡容量', `${s1.block} → ${s2.block}`]);
      if (s1.dmg) rows.push(['伤害', `${s1.dmg} → ${s2.dmg}`]);
      if (s1.rate) rows.push(['攻击间隔', `${s1.rate} 秒`]);
      if (s1.range) rows.push(['范围', `${s1.range} → ${s2.range}`]);
      if (s1.half) rows.push(['扇形半角', `${s1.half}° → ${s2.half}°`]);
      if (s1.heal) rows.push(['治疗', `${s1.heal}/秒 → ${s2.heal}/秒`]);
      if (s1.lure) rows.push(['诱敌半径', `${s1.lure} → ${s2.lure}`]);
      let h = `<div class="cx-head"><img src="${this.ico(k)}" alt=""><div><h3>${d.name}</h3><div class="sub">${d.role} · ${d.placeName}</div></div></div>
        <p>${d.desc}</p>${this._statsRows(rows)}`;
      if (d.upgrade) h += `<div class="cx-sec"><h4>升级到 2 级（${d.upgrade.cost} 算力${d.upgrade.intel ? ` + ${d.upgrade.intel} 情报` : ''}）</h4><p>${d.upgrade.desc}</p>`;
      if (d.branches) {
        h += '<div class="cx-branch">';
        for (const b of ['A', 'B']) h += `<div><b>分支 ${b} · ${d.branches[b].name}</b><p>${d.branches[b].desc}</p></div>`;
        h += '</div>';
      }
      h += '</div>';
      if (d.skill) h += `<div class="cx-sec"><h4>主动技能 · ${d.skill.name}</h4><p>${d.skill.desc} 冷却 ${s1.skillCd} 秒。</p></div>`;
      return h;
    }
    if (ENEMIES[k]) {
      const d = ENEMIES[k];
      const rows = [['生命', d.hp], ['速度', `${d.speed} 格/秒`], ['进入出口', `中枢 -${d.core}`], ['阻挡占用', d.flying ? '不可阻挡' : d.block], ['回收算力', d.reward]];
      if (d.melee) rows.push(['近战', `${d.melee.dmg} 伤害 / ${d.melee.rate} 秒`]);
      if (d.ranged) rows.push(['远程', `${d.ranged.dmg} 伤害 / ${d.ranged.rate} 秒 · 射程 ${d.ranged.range}`]);
      if (d.aura) rows.push(['护盾', `${d.aura.shield} 点 / ${d.aura.rate} 秒 · 半径 ${d.aura.r}`]);
      if (d.payload) rows.push(['载荷', `${d.payload.dmg} 伤害 · 半径 ${d.payload.r}`]);
      return `<div class="cx-head"><img src="${this.ico(k)}" alt=""><div><h3>${d.name}</h3><div class="sub">${d.tag}${d.key ? ' · 重点威胁（消灭获得情报）' : ''}</div></div></div>
        <p>${d.desc}</p>${this._statsRows(rows)}`;
    }
    if (BOSSES[k]) {
      const d = BOSSES[k];
      return `<div class="cx-head"><img src="${this.ico(k)}" alt=""><div><h3>${d.name}</h3><div class="sub">Boss · ${d.title}</div></div></div>
        <p>${d.desc}</p>${this._statsRows([['生命', d.hp], ['速度', `${d.speed} 格/秒`], ['进入出口', `中枢 -${d.core}`], ['出现', `${MAPS.find((m) => m.id === d.map).name} 第 ${d.wave} 波`], ['阶段', d.phases.join(' → ')]])}`;
    }
    if (ITEMS[k]) {
      const d = ITEMS[k];
      return `<div class="cx-head"><img src="${this.ico(k)}" alt=""><div><h3>${d.name}</h3><div class="sub">道具 · 消耗 ${d.cost} ${d.res === 'intel' ? '情报' : '算力'} · 冷却 ${d.cd} 秒</div></div></div>
        <p>${d.desc}</p>${this._statsRows([['投放位置', d.place], ['消耗', `${d.cost} ${d.res === 'intel' ? '情报' : '算力'}`], ['使用间隔', `${d.cd} 秒`]])}`;
    }
    const st = STATUS_INFO.find((s) => s.key === k);
    if (st) return `<div class="cx-head"><div><h3>${st.name}</h3><div class="sub">状态</div></div></div><p>${st.desc}</p>`;
    const tm = { link: CELL.LINK, old: CELL.OLD, platform: CELL.PLATFORM, node: CELL.NODE, entrance: CELL.ENTRANCE, exit: CELL.EXIT, facility: CELL.FACILITY, flow: CELL.FLOW, gap: CELL.GAP }[k];
    if (tm != null) return `<div class="cx-head"><div><h3>${TERRAIN_INFO[tm].name}</h3><div class="sub">地形</div></div></div><p>${TERRAIN_INFO[tm].desc}</p>`;
    return this._helpSection(k);
  }

  _helpSection(k) {
    if (k === 'camera') return `<h3>镜头（与 Blender 视图操作一致）</h3><ul>
      <li><kbd>中键拖动</kbd> 环绕观察</li><li><kbd>Shift</kbd> + <kbd>中键拖动</kbd> 平移</li><li><kbd>滚轮</kbd> 缩放（朝光标所在位置）</li>
      <li><kbd>H</kbd> 或顶栏的 ⌖ 按钮回到默认视角；默认视角下整张地图完整可见</li>
      <li>键盘辅助：<kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> 环绕，<kbd>+</kbd><kbd>-</kbd> 缩放</li>
      <li>左键只用于点选和拖放部署；右键或 <kbd>Esc</kbd> 取消当前操作</li></ul>`;
    if (k === 'deploy') return `<h3>部署、升级与道具</h3><ul>
      <li>把底部部署栏的卡片<b>拖到地图上</b>即可部署；也可以先点击卡片，再点击地图。</li>
      <li>拖动时会显示可部署位置、作用范围；部署在交换节点上的设备会预览各入口的新路线。</li>
      <li><b>拦截器</b>放下后移动鼠标设定朝向，再点一次确认；右键或 <kbd>Esc</kbd> 取消。</li>
      <li>选中塔后可升级、释放技能、撤下（返还 ${Math.round(REFUND * 100)}% 算力）。蜜罐和拦截器升 2 级时二选一分支。</li>
      <li>道具：点击卡片后在地图上选择位置，预览影响范围与路线变化，再点击“确认投放”。</li>
      <li>会封死某个入口或场上敌人的操作无法完成，也不消耗资源；被拒绝时场上会标出封死位置。</li></ul>`;
    if (k === 'hotkeys') return `<h3>快捷键</h3><ul>
      <li><kbd>1</kbd>–<kbd>6</kbd> 选择塔，<kbd>Q</kbd> <kbd>W</kbd> <kbd>E</kbd> 选择道具</li>
      <li><kbd>空格</kbd> 暂停 / 继续，<kbd>F</kbd> 切换速度，<kbd>Enter</kbd> 立即开始下一波 / 确认投放</li>
      <li><kbd>U</kbd> 升级选中的塔，<kbd>X</kbd> 撤下选中的塔，<kbd>S</kbd> 释放选中塔的技能</li>
      <li><kbd>H</kbd> 默认视角，<kbd>Esc</kbd> 取消操作 / 打开菜单</li></ul>`;
    return `<h3>规则速览</h3><ul>
      <li><b>算力</b>随时间增长、消灭敌人回收，用于部署塔和备份还原；<b>情报</b>通过波次、消灭重点威胁（洪泛团、加壳器）和交战中守住隔离节点获得，用于隔离节点、升级分支和情报道具。两者不能互换。</li>
      <li>在交换节点上部署防火墙、网闸，或插入应急隔离器，会<b>隔离节点</b>；设备被毁、撤下或失效后恢复直通，并进入 ${8} 秒的再次隔离间隔。</li>
      <li>敌人始终沿当前最短路线前进；道路或通行速度变化时，场上敌人从当前位置重新寻路。</li>
      <li>敌人进入出口，中枢完整度下降；归零即失败，撑过全部波次即胜利。</li></ul>`;
  }

  buildHelp() {
    $('help-body').innerHTML = `<div class="help-cols"><div>${this._helpSection('camera')}${this._helpSection('deploy')}</div><div>${this._helpSection('hotkeys')}${this._helpSection('rules')}</div></div>`;
  }

  buildSettings() {
    const a = this.app.audio;
    const row = (k, n) => `<div class="set-row"><label>${n}</label><input type="range" min="0" max="100" value="${Math.round(a.vol[k] * 100)}" data-vol="${k}"><span class="val">${Math.round(a.vol[k] * 100)}</span></div>`;
    $('settings-body').innerHTML = `${row('master', '总音量')}${row('music', '音乐与环境声')}${row('sfx', '音效')}
      <div class="set-row"><label>静音</label><button class="btn${a.muted ? ' on' : ''}" id="set-mute">${a.muted ? '已静音' : '未静音'}</button></div>
      <div class="set-row"><label>画质</label>
        <button class="btn${this.app.quality === 'high' ? ' on' : ''}" data-q="high">高</button>
        <button class="btn${this.app.quality === 'mid' ? ' on' : ''}" data-q="mid">中</button>
        <button class="btn${this.app.quality === 'low' ? ' on' : ''}" data-q="low">低</button>
        <span class="lbl">高：辉光 + 阴影 + 抗锯齿；中：关闭阴影；低：关闭辉光与阴影</span></div>`;
    for (const el of $('settings-body').querySelectorAll('input[type=range]')) {
      el.addEventListener('input', () => { a.setVolume(el.dataset.vol, el.value / 100); el.nextElementSibling.textContent = el.value; });
    }
    $('set-mute').addEventListener('click', () => { a.setMuted(!a.muted); this.app.syncMute(); this.buildSettings(); });
    for (const b of $('settings-body').querySelectorAll('[data-q]')) b.addEventListener('click', () => { this.app.setQuality(b.dataset.q); this.buildSettings(); });
  }

  // ------------------------------------------------------------ 战斗 HUD 刷新
  _set(id, v) {
    if (this.cache[id] === v) return;
    this.cache[id] = v;
    const el = $(id);
    if (el) el.textContent = v;
  }

  refresh() {
    const app = this.app, g = app.game;
    if (!g) return;
    const set = (id, v) => this._set(id, v);
    set('v-compute', String(Math.floor(g.compute)));
    set('v-intel', String(g.intel));
    set('v-core', String(Math.ceil(g.core)));
    const fill = $('core-fill');
    const cf = `${Math.max(0, g.core / g.coreMax * 100).toFixed(1)}%`;
    if (this.cache.cf !== cf) { this.cache.cf = cf; fill.style.width = cf; fill.className = g.core > 60 ? '' : (g.core > 30 ? 'mid' : 'low'); }
    const total = g.map.waves.length;
    set('tb-wave', `${Math.max(0, g.waveIdx + 1)}/${total}`);
    let st = '交战中', cls = 'chip';
    if (g.state === 'prep') { st = `备战中 ${Math.ceil(g.breakT)}s`; cls = 'chip warn'; }
    else if (g.state === 'break') { st = `下一波 ${Math.ceil(g.breakT)}s`; cls = 'chip good'; }
    else if (g.state === 'won') { st = '防御成功'; cls = 'chip good'; }
    else if (g.state === 'lost') { st = '中枢失守'; cls = 'chip bad'; }
    set('tb-wave-state', st);
    const stEl = $('tb-wave-state');
    if (this.cache.stc !== cls) { this.cache.stc = cls; stEl.className = cls; }
    this._forecast(g);
    // 部署栏
    const act = app.act;
    for (const type of Object.keys(this.cards)) {
      const el = this.cards[type];
      const isItem = !!ITEMS[type];
      let lack = false, cd = 0;
      if (isItem) {
        const d = ITEMS[type];
        lack = g[d.res] < d.cost;
        cd = g.itemCd[type];
      } else {
        lack = g.compute < TOWERS[type].cost.compute;
      }
      const armed = act && act.type === type;
      const key = `${lack}${armed}${cd > 0 ? Math.ceil(cd) : 0}`;
      if (el._k !== key) {
        el._k = key;
        el.classList.toggle('lack', lack);
        el.classList.toggle('armed', !!armed);
        const cdel = el.querySelector('.cd');
        cdel.classList.toggle('hidden', !(cd > 0));
        cdel.textContent = cd > 0 ? Math.ceil(cd) : '';
      }
    }
    this._boss(g);
    this._updateSel(g);
    const pu = $('btn-pause');
    const pk = app.paused ? '▶' : '❚❚';
    if (this.cache.pk !== pk) { this.cache.pk = pk; pu.textContent = pk; pu.classList.toggle('on', app.paused); }
  }

  _forecast(g) {
    const total = g.map.waves.length;
    let idx, head;
    if (g.state === 'prep') { idx = 0; head = `第 1 波 · 即将来袭`; }
    else if (g.state === 'break') { idx = g.waveIdx + 1; head = `第 ${idx + 1} 波 · 即将来袭`; }
    else { idx = g.waveIdx; head = `第 ${idx + 1} 波 · 进行中`; }
    const wave = g.map.waves[Math.min(idx, total - 1)];
    const per = {};
    for (const grp of wave) { (per[grp.e] = per[grp.e] || []).push(grp); }
    const running = g.state === 'running';
    const remain = running ? g.enemies.length + g.spawnQ.length : 0;
    const key = `${idx}|${g.state}|${remain}|${this.app.known.size}`;
    if (key === this.lastFc) return;
    this.lastFc = key;
    let html = `<div class="fc-row"><span class="lbl">${head}</span></div>`;
    for (const k of g.entranceKeys) {
      const list = per[k] || [];
      const items = list.map((grp) => {
        const isBoss = !!BOSSES[grp.t];
        const isNew = !g.known.has(grp.t) && !this.app.known.has(grp.t);
        return `<span class="fc-item${isBoss ? ' boss' : ''}${isNew ? ' new' : ''}" title="${enemyName(grp.t)}"><img src="${this.ico(grp.t)}" alt="">×<span class="n">${grp.n}</span></span>`;
      }).join('');
      html += `<div class="fc-row"><span class="fc-ent" style="background:${ENTRANCE_COLORS[k]}">${k}</span><span class="fc-name">${g.entrances[k].name}</span><span class="fc-items">${items || '<span class="lbl">无</span>'}</span></div>`;
    }
    const isFlood = g.entranceKeys.length === 3 && wave.some((x) => x.gap <= 0.65);
    const unseen = [...new Set(wave.map((x) => x.t))].filter((t) => !g.known.has(t) && !this.app.known.has(t));
    if (isFlood) html += '<div class="fc-note">⚠ 洪峰：三个入口同时大量出兵</div>';
    if (unseen.length) html += `<div class="fc-note">新威胁：${unseen.map(enemyName).join('、')}</div>`;
    if (g.map.waves.length - 1 === idx) html += '<div class="fc-note">最终波：Boss 登场</div>';
    $('fc-body').innerHTML = html;
    $('fc-actions').innerHTML = running
      ? `<span class="lbl">本波剩余敌人：<b class="num">${remain}</b></span>`
      : (g.state === 'won' || g.state === 'lost' ? '' : '<button class="btn primary" id="btn-nextwave">立即开始下一波（Enter）</button>');
    const b = $('btn-nextwave');
    if (b) b.addEventListener('click', () => this.app.nextWave());
  }

  _boss(g) {
    const boss = g.enemies.find((e) => e.isBoss && !e.dead);
    const bar = $('bossbar');
    if (!boss) { if (!bar.classList.contains('hidden')) bar.classList.add('hidden'); return; }
    bar.classList.remove('hidden');
    const name = `${boss.def.name} · ${boss.def.title}`;
    if (this.cache.bn !== name) { this.cache.bn = name; bar.querySelector('.bb-name').textContent = name; }
    const w = `${Math.max(0, boss.hp / boss.maxHp * 100).toFixed(1)}%`;
    if (this.cache.bw !== w) { this.cache.bw = w; bar.querySelector('.bb-fill').style.width = w; }
    const ph = boss.def.phases[boss.boss.stage] || '';
    const txt = `阶段 ${boss.boss.stage + 1}/${boss.def.phases.length} · ${ph}${boss.boss.stage === 0 && boss.cloakable ? (boss.revealed ? '（已暴露）' : '（潜伏：需检测）') : ''}`;
    if (this.cache.bp !== txt) { this.cache.bp = txt; bar.querySelector('.bb-phase').textContent = txt; }
  }

  // ------------------------------------------------------------ 选中面板
  setSelection(sel) {
    this.sel = sel;
    this.selKey = '';
    this._renderSel();
  }

  _renderSel() {
    const g = this.app.game;
    const body = $('sel-body');
    const sel = this.sel;
    if (!g || !sel) {
      $('sel-title').textContent = '选中信息';
      body.innerHTML = '<div class="sel-empty">点击场上的塔、敌人或地块查看详情。<br><br>拖动底部卡片到地图上部署设备；选中塔后可升级、释放技能或撤下。</div>';
      return;
    }
    if (sel.kind === 'tower') {
      const t = g.towerById.get(sel.id);
      if (!t) { this.sel = null; this._renderSel(); return; }
      const d = t.def, s = t.stats;
      const lv = t.level === 2 ? (t.branch ? `2 级 · ${d.branches[t.branch].name}` : '2 级') : '1 级';
      const ico = this.ico(t.type + (t.branch || '')) || this.ico(t.type);
      $('sel-title').textContent = '设备';
      const rows = [['耐久', `${Math.ceil(t.hp)} / ${t.maxHp}`]];
      if (s.block) rows.push(['阻挡', `${t.load} / ${s.block}`]);
      if (s.dmg) rows.push(['伤害', s.dmg]);
      if (s.rate) rows.push(['间隔', `${s.rate} 秒`]);
      if (s.range) rows.push(['范围', s.range]);
      if (s.half) rows.push(['扇形', `${s.half}°`]);
      if (s.heal) rows.push(['治疗', `${s.heal}/秒 × ${s.targets}`]);
      if (s.lure) rows.push(['诱敌半径', s.lure]);
      if (s.regen) rows.push(['自恢复', `${s.regen}/秒`]);
      rows.push(['击杀', t.kills]);
      let h = `<div class="sel-head"><img src="${ico}" alt=""><div><div class="nm">${d.name}</div><div class="sub">${lv} · ${d.role}</div></div></div>
        <div class="tags" id="sel-tags"></div>
        <div class="hpbar" id="sel-hp"><div></div></div><div class="hp-row"><span>生命</span><span class="num" id="sel-hptxt"></span></div>
        <div class="hpbar shield" id="sel-sh"><div></div></div>
        <div class="stats">${rows.map(([a, b]) => `<div><span>${a}</span><span>${b}</span></div>`).join('')}</div>
        <div class="desc">${t.node ? `部署在「${t.node.name}」上：隔离该节点${t.type === 'firewall' ? '，并拦截相邻链路上的敌人' : ''}。` : d.desc}</div>
        <div class="sel-actions">`;
      if (t.level === 1) {
        if (d.branches) {
          h += `<div class="branch-btns">${['A', 'B'].map((b) => `<button class="btn branch" data-branch="${b}"><b>分支 ${b} · ${d.branches[b].name}</b><small>${d.branches[b].desc}</small><span class="cost">${costHtml({ compute: d.upgrade.cost, intel: d.upgrade.intel })}</span></button>`).join('')}</div>`;
        } else {
          h += `<button class="btn" id="sel-up">升级到 2 级<span class="cost">${costHtml(d.upgrade)}</span></button><div class="skill-desc">${d.upgrade.desc}</div>`;
        }
      }
      if (d.skill) h += `<button class="btn warn" id="sel-skill">${d.skill.name}<span class="cost" id="sel-skillcd"></span></button><div class="skill-desc">${d.skill.desc}</div>`;
      h += `<button class="btn danger" id="sel-rm">撤下<span class="cost c-compute">+${g.refundOf(t)}</span></button></div>`;
      body.innerHTML = h;
      const up = $('sel-up');
      if (up) up.addEventListener('click', () => this.app.upgradeSel());
      for (const b of body.querySelectorAll('[data-branch]')) b.addEventListener('click', () => this.app.upgradeSel(b.dataset.branch));
      const sk = $('sel-skill'); if (sk) sk.addEventListener('click', () => this.app.castSel());
      $('sel-rm').addEventListener('click', () => this.app.removeSel());
    } else if (sel.kind === 'enemy') {
      const e = g.enemyById.get(sel.id);
      if (!e) { this.sel = null; this._renderSel(); return; }
      const d = e.def;
      $('sel-title').textContent = e.isBoss ? 'Boss' : '威胁';
      const rows = [['生命', `${Math.ceil(e.hp)} / ${e.maxHp}`], ['速度', `${e.speed} 格/秒`], ['进入出口', `中枢 -${d.core}`], ['入口', e.entrance], ['目标出口', e.exitKey || '-']];
      if (!d.flying) rows.push(['阻挡占用', d.block || '不可阻挡']);
      if (d.melee) rows.push(['近战', `${d.melee.dmg} / ${d.melee.rate} 秒`]);
      if (d.ranged) rows.push(['远程', `${d.ranged.dmg} / ${d.ranged.rate} 秒`]);
      if (d.aura) rows.push(['护盾', `${d.aura.shield}`]);
      if (e.isCopy) rows.push(['复制体', '不再复制']);
      body.innerHTML = `<div class="sel-head"><img src="${this.ico(e.type)}" alt=""><div><div class="nm">${d.name}</div><div class="sub">${e.isBoss ? d.title : d.tag}</div></div></div>
        <div class="tags" id="sel-tags"></div>
        <div class="hpbar" id="sel-hp"><div></div></div><div class="hp-row"><span>生命</span><span class="num" id="sel-hptxt"></span></div>
        <div class="hpbar shield" id="sel-sh"><div></div></div>
        <div class="stats">${rows.map(([a, b]) => `<div><span>${a}</span><span>${b}</span></div>`).join('')}</div>
        <div class="desc">${d.desc}</div>`;
    } else if (sel.kind === 'cell') {
      const g2 = g, t = g2.type[sel.idx];
      const info = TERRAIN_INFO[t];
      $('sel-title').textContent = '地块';
      let h = `<div class="sel-head"><div><div class="nm">${info.name}</div><div class="sub">坐标 (${sel.idx % g2.cols}, ${(sel.idx / g2.cols) | 0})</div></div></div><div class="desc">${info.desc}</div>`;
      const node = g2.nodeAt[sel.idx];
      if (node) {
        const dev = node.device;
        h += `<div class="stats"><div><span>状态</span><span>${dev ? '隔离中' : (node.relock > 0 ? `再次隔离 ${Math.ceil(node.relock)}s` : '直通')}</span></div><div><span>设备</span><span>${dev ? (dev.kind === 'tower' ? g2.towerById.get(dev.id)?.def.name : '应急隔离器') : '无'}</span></div></div><div class="desc"><b>${node.name}</b>：${node.desc}</div>`;
      }
      const pass = g2.entranceKeys.filter((k) => g2.routes[k].cells && g2.routes[k].cells.includes(sel.idx));
      if (pass.length) h += `<div class="desc">经过的路线：${pass.map((k) => `<b style="color:${ENTRANCE_COLORS[k]}">${k} → ${g2.routes[k].exit}</b>`).join('、')}</div>`;
      const tw = g2.towerAt[sel.idx];
      if (tw) h += `<div class="desc">此处设备：${tw.def.name}</div>`;
      body.innerHTML = h;
    }
  }

  _updateSel(g) {
    const sel = this.sel;
    if (!sel) return;
    if (sel.kind === 'cell') return;
    const o = sel.kind === 'tower' ? g.towerById.get(sel.id) : g.enemyById.get(sel.id);
    if (!o || o.dead) { if (sel.kind === 'enemy') { this.sel = null; this._renderSel(); } return; }
    const hp = $('sel-hp');
    if (!hp) { this._renderSel(); return; }
    const f = Math.max(0, o.hp / o.maxHp);
    hp.firstElementChild.style.width = `${(f * 100).toFixed(1)}%`;
    hp.className = 'hpbar' + (f > 0.6 ? '' : (f > 0.3 ? ' mid' : ' low'));
    $('sel-hptxt').textContent = `${Math.ceil(o.hp)} / ${o.maxHp}`;
    const sh = $('sel-sh');
    sh.style.display = o.shield > 0 ? '' : 'none';
    sh.firstElementChild.style.width = `${Math.min(100, o.shield / (sel.kind === 'tower' ? 140 : 40) * 100).toFixed(0)}%`;
    const tags = [];
    if (sel.kind === 'tower') {
      if (o.encrypted > 0) tags.push(['bad', `加密 ${o.encrypted.toFixed(1)}s`]);
      if (o.shield > 0) tags.push(['good', `护盾 ${Math.ceil(o.shield)}`]);
      if (o.jam > 0) tags.push(['warn', `路由抖动 ${o.jam.toFixed(1)}s`]);
      if (o.blocked && o.blocked.size) tags.push(['warn', `阻挡 ${o.blocked.size}`]);
      if (o.type === 'repair' && o.healIds.length) tags.push(['good', '治疗中']);
      const cd = $('sel-skillcd');
      if (cd) { const txt = o.skillCd > 0 ? `${Math.ceil(o.skillCd)} 秒` : '就绪'; if (cd.textContent !== txt) cd.textContent = txt; $('sel-skill').disabled = o.skillCd > 0 || o.encrypted > 0; }
      const up = $('sel-up');
      if (up) up.disabled = !g.canUpgrade(o).ok;
      for (const b of document.querySelectorAll('#sel-body [data-branch]')) b.disabled = !g.canUpgrade(o, b.dataset.branch).ok;
    } else {
      if (o.def.disguised || o.cloakable) tags.push(o.revealed ? ['good', '已显形'] : ['warn', '伪装 / 潜伏']);
      if (o.shield > 0) tags.push(['good', `护盾 ${Math.ceil(o.shield)}`]);
      if (o.stunT > 0) tags.push(['warn', `困住 ${o.stunT.toFixed(1)}s`]);
      if (o.slowT > 0) tags.push(['intel', '减速']);
      if (o.markT > 0) tags.push(['warn', '标记']);
      if (o.boss && o.boss.armor > 0) tags.push(['bad', `护甲 ${Math.round(o.boss.armor * 100)}%`]);
      if (o.blockedBy) tags.push(['warn', '被阻挡']);
      if (o.assault) tags.push(['bad', '冲击节点']);
      if (o.luredBy) tags.push(['warn', '被诱骗']);
    }
    const tk = tags.map((t) => t[1]).join('|');
    if (this.cache.tags !== tk) { this.cache.tags = tk; $('sel-tags').innerHTML = tags.map(([c, s]) => `<span class="tag ${c}">${s}</span>`).join(''); }
  }

  // ------------------------------------------------------------ 提示
  toast(text, cls = '', dur = 2600) {
    const box = $('toasts');
    while (box.children.length >= 4) box.firstChild.remove();
    const el = document.createElement('div');
    el.className = 'toast ' + cls;
    el.textContent = text;
    box.appendChild(el);
    this.toasts.push({ el, t: 0, dur: dur / 1000 });
  }

  // 提示与横幅的寿命按对局时间推进（导出模式下同样按帧推进）
  tick(dt) {
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      const t = this.toasts[i];
      t.t += dt;
      if (t.t >= t.dur && !t.out) { t.out = true; t.el.classList.add('out'); }
      if (t.t >= t.dur + 0.32) { t.el.remove(); this.toasts.splice(i, 1); }
    }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) $('banner').className = 'hidden'; }
  }

  log(text, cls = '') {
    const g = this.app.game;
    const t = g ? fmtTime(g.time) : '00:00';
    this.logs.push({ t, text, cls });
    if (this.logs.length > 40) this.logs.shift();
    const body = $('log-body');
    if (!body) return;
    body.innerHTML = this.logs.slice(-9).map((l) => `<div class="log-line ${l.cls}"><span class="t">${l.t}</span><span>${esc(l.text)}</span></div>`).join('');
  }

  clearLog() { this.logs.length = 0; const b = $('log-body'); if (b) b.innerHTML = ''; this.lastFc = ''; this.cache = {}; }

  banner(b1, b2 = '', cls = '') {
    const el = $('banner');
    el.className = cls;
    el.innerHTML = `<div class="b1">${esc(b1)}</div><div class="b2">${esc(b2)}</div>`;
    // 重新触发入场动画
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    this.bannerT = 2.4;
  }

  setHint(text, cls = '') {
    const el = $('hint');
    if (this.cache.hint === text + cls) return;
    this.cache.hint = text + cls;
    el.textContent = text;
    el.className = cls;
  }

  showConfirm(text, onOk) {
    const el = $('confirmbar');
    el.classList.remove('hidden');
    el.innerHTML = `<span class="txt">${esc(text)}</span><button class="btn primary" id="cf-ok">确认投放（Enter）</button><button class="btn" id="cf-no">取消（Esc）</button>`;
    $('cf-ok').addEventListener('click', () => onOk());
    $('cf-no').addEventListener('click', () => this.app.cancelAct());
  }

  hideConfirm() { $('confirmbar').classList.add('hidden'); }

  setSubtitle(text) {
    const el = $('subtitle');
    if (!text) { if (!el.classList.contains('hidden')) el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    if (el.textContent !== text) el.textContent = text;
  }

  // ------------------------------------------------------------ 事件
  handleEvents(events) {
    const app = this.app, g = app.game;
    for (const ev of events) {
      switch (ev.type) {
        case 'wave': {
          this.banner(`第 ${ev.idx + 1} 波`, ev.flood ? '洪峰 · 三路同时来袭' : g.map.name, ev.flood ? 'flood' : '');
          this.log(`第 ${ev.idx + 1} 波开始${ev.flood ? '（洪峰）' : ''}`, 'warn');
          break;
        }
        case 'newEnemy': {
          const d = ENEMIES[ev.enemy] || BOSSES[ev.enemy];
          if (BOSSES[ev.enemy]) {
            this.banner(`Boss · ${d.name}`, d.title, 'boss');
            this.toast(`Boss 登场：${d.name}（入口 ${ev.entrance}）`, 'bad', 4200);
            this.log(`Boss「${d.name}」自入口 ${ev.entrance} 现身`, 'bad');
          } else {
            this.toast(`新威胁登场：${d.name}（入口 ${ev.entrance}）· ${d.tag}`, 'warn', 3600);
            this.log(`新威胁「${d.name}」自入口 ${ev.entrance} 出现`, 'warn');
          }
          break;
        }
        case 'waveClear': this.toast(`第 ${ev.idx + 1} 波已击退 · 算力 +${ev.bonus} · 情报 +1`, 'good'); this.log(`第 ${ev.idx + 1} 波击退，算力 +${ev.bonus}`, 'good'); break;
        case 'node': {
          const nm = ev.node.name;
          if (ev.isolated) this.log(`节点「${nm}」被隔离`, 'route');
          else { this.log(`节点「${nm}」恢复直通，${8} 秒内不能再次隔离`, 'warn'); if (ev.reason === 'destroyed' || ev.reason === 'isolator') this.toast(`「${nm}」的隔离被打破，道路重新打开`, 'bad'); }
          break;
        }
        case 'routes': {
          if (ev.changed.length && ev.reason !== 'init') {
            const txt = ev.changed.map((k) => `${k} → ${g.routes[k].exit}`).join('，');
            this.log(`路线更新：${txt}`, 'route');
            if (ev.reason === 'isolate' || ev.reason === 'release' || ev.reason === 'slow' || ev.reason === 'slowEnd' || ev.reason === 'block' || ev.reason === 'unblock') this.toast(`改道：入口 ${txt}`, '', 2400);
          }
          break;
        }
        case 'denied': this.toast(`操作被拒：${ev.reason}`, 'bad'); this.log(`操作被拒：${ev.reason}`, 'bad'); break;
        case 'towerDown': this.toast(`${ev.tower.def.name}被摧毁${ev.tower.node ? `，节点「${ev.tower.node.name}」恢复直通` : ''}`, 'bad'); this.log(`${ev.tower.def.name}被摧毁`, 'bad'); break;
        case 'leak': this.log(`${ev.enemy.def.name}进入出口 ${ev.exit}，中枢 -${ev.dmg}`, 'bad'); break;
        case 'intel': this.log(ev.reason === 'hold' ? `守住节点「${ev.node.name}」，情报 +1` : `消灭重点威胁「${ev.enemy.def.name}」，情报 +1`, 'intel'); break;
        case 'warning': this.toast(ev.kind === 'flood' ? '预警：万傀的“洪峰”即将冲击目标' : (ev.kind === 'lock' ? '预警：蛰影即将锁死前方一段运维环' : '预警：蜃楼即将制造路由黑洞'), 'bad', 2400); this.log('Boss 发出地形预警', 'bad'); break;
        case 'terrain': if (ev.on) this.log(ev.kind === 'lock' ? '一段运维环被锁死，路线重新收敛' : '路由黑洞出现，路线重新收敛', 'bad'); break;
        case 'bossPhase': this.toast(`${ev.enemy.def.name} · ${ev.name}`, 'bad', 3000); this.log(`${ev.enemy.def.name}进入「${ev.name}」`, 'bad'); break;
        case 'bossFail': this.log(`${ev.enemy.def.name}找不到不会封死的位置`, 'warn'); break;
        case 'payload': this.log('未显形的木马被范围攻击消灭，载荷释放', 'bad'); break;
        case 'item': this.log(ev.kind === 'isolator' ? `应急隔离器插入「${ev.node.name}」` : (ev.kind === 'downgrade' ? '协议降级生效' : '备份还原完成'), 'route'); break;
        case 'assaultStart': this.log(`洪泛团转向冲击节点「${ev.node.name}」`, 'warn'); break;
        case 'wormCopy': this.log('蠕虫经过直通节点，复制出同伴', 'warn'); break;
        case 'reveal': if (ev.reason === 'sandbox') this.log('沙箱检测到伪装目标', 'good'); break;
        case 'flood': this.log('洪峰命中目标', 'bad'); break;
        case 'storm': this.log('路由风暴冲击附近设备', 'bad'); break;
        case 'lost': this.log('中枢完整度归零，防御失败', 'bad'); break;
        case 'won': this.log('全部波次击退，防御成功', 'good'); break;
        default: break;
      }
    }
  }

  // ------------------------------------------------------------ 事件报告
  showResult(g) {
    const win = g.state === 'won';
    const st = g.stats;
    const kills = Object.values(st.kills).reduce((a, b) => a + b, 0);
    const grade = !win ? 'F' : (g.core >= 90 ? 'S' : (g.core >= 70 ? 'A' : (g.core >= 40 ? 'B' : 'C')));
    $('result').querySelector('.report').className = 'report panel ' + (win ? 'win' : 'lose');
    $('rep-tag').textContent = `事件报告 · ${g.map.name} · ${fmtTime(g.time)}`;
    $('rep-title').textContent = win ? '防御成功' : '中枢失守';
    $('rep-sub').textContent = win
      ? `守护进程撑过了全部 ${g.map.waves.length} 波入侵，中枢完整度 ${Math.ceil(g.core)}%。`
      : `入侵在第 ${g.waveIdx + 1} 波突破了防线。`;
    const cell = (k, v, hl) => `<div class="rep-cell${hl ? ' hl' : ''}"><div class="k">${k}</div><div class="v">${v}</div></div>`;
    const killItems = Object.keys(st.kills).map((t) => `<span class="fc-item"><img src="${this.ico(t)}" alt="">${enemyName(t)} ×<span class="n">${st.kills[t]}</span></span>`).join('') || '<span class="lbl">无</span>';
    $('rep-body').innerHTML = `<div class="rep-grade">${grade}</div>
      <div class="rep-grid">${cell('击退波次', `${st.waves}/${g.map.waves.length}`)}${cell('中枢完整度', `${Math.ceil(g.core)}%`, win)}${cell('消灭威胁', kills)}${cell('漏过威胁', st.leaks)}
      ${cell('部署设备', st.built)}${cell('损毁设备', st.lost)}${cell('改道次数', st.reroutes)}${cell('守点时长', `${Math.round(st.hold)}s`)}
      ${cell('算力收入', Math.floor(st.earned))}${cell('算力投入', Math.floor(st.spent))}${cell('情报获得', st.intel)}${cell('使用道具', st.items)}</div>
      <div class="rep-sec"><h4>歼灭明细</h4><div class="rep-kills">${killItems}</div></div>
      <div class="rep-sec"><h4>处置摘要</h4><div class="rep-line">共隔离节点 ${st.isolated} 次，场上路线变更 ${st.reroutes} 次，${st.lost ? `损失设备 ${st.lost} 座` : '没有损失设备'}。${win ? '建议：尝试用更少的改道或不同的分支组合取得更高评级。' : '建议：尽早隔离关键节点让流量汇合，并在节点旁部署修复进程。'}</div></div>`;
    this.show('result');
  }
}
