// Battle HUD: resources, threat forecast, system log, deploy dock, inspector
// and on-screen prompts. Reads the session's game; never changes it directly.
import { ECON, TOWERS, ENEMIES, ITEMS, ITEM_ORDER, STATUS_TEXT, TERRAIN_TEXT } from '../sim/data.js';
import { isSurgeWave } from '../sim/game.js';
import { ROUTE_CSS } from '../render/themes.js';
import { h, clear, setText, setHTML, setStyle, toggle, fmtTime } from './dom.js';
import { icon } from './icons.js';
import { portraitKey } from './portraits.js';
import { statRows, placesText, towerStats, COUNTERS, ROLE_GROUPS, refundOf } from './info.js';

export class Hud {
  constructor(root, session, portraits) {
    this.root = root;
    this.session = session;
    this.portraits = portraits;
    this.el = h('div.hud', { style: { position: 'absolute', inset: '0', 'pointer-events': 'none' } });
    root.append(this.el);
    this.cards = {};
    this.itemCards = {};
    this.selection = null;
    this.logLines = [];
    this.noticeTimes = new Map();
    this.buildTop();
    this.buildLeft();
    this.buildDock();
    this.toasts = h('div.toasts');
    this.banner = h('div.banner');
    this.notices = h('div.notice');
    this.hint = h('div.hintbar.hidden');
    this.tooltip = h('div.tooltip.panel.hidden');
    this.inspector = h('div.inspector.panel.hidden', { style: { 'pointer-events': 'auto' } });
    this.pausedTag = h('div.paused-tag.hidden', '已暂停');
    this.el.append(this.toasts, this.banner, this.notices, this.hint, this.inspector, this.pausedTag, this.tooltip);
    this.timers = [];
    this.t = 0;
    this.log(`守护进程已接管「${session.game.map.name}」`, 'good');
    this.log(session.mode === 'demo' ? '实战演示：战场已就位' : '部署防线后呼叫流量接入 [N]');
  }

  destroy() {
    this.timers = [];
    this.el.remove();
  }

  /** UI timers follow the frame clock, so exported video matches live play. */
  later(fn, ms) { this.timers.push({ at: this.t + ms / 1000, fn }); }

  runTimers(dt) {
    this.t += dt;
    for (const timer of this.timers.filter((x) => x.at <= this.t)) timer.fn();
    this.timers = this.timers.filter((x) => x.at > this.t);
  }

  // ------------------------------------------------------------ construction
  buildTop() {
    const s = this.session, map = s.game.map;
    this.waveNum = h('b.num');
    this.waveSub = h('span');
    const mission = h('div.mission.panel',
      h('div', h('div.name', map.name), h('div.sub', `汐域 / ${map.code} · `, this.clock = h('span'))),
      h('div.wave', this.waveNum, this.waveSub));

    const res = (cls, ico, label, extra) => {
      const value = h('b.num'), small = h('small');
      const node = h(`div.res.${cls}`, { html: icon(ico) });
      node.append(h('div', h('label', label), h('div', value, small), extra));
      return { node, value, small };
    };
    this.rCompute = res('compute', 'compute', '算力');
    this.rIntel = res('intel', 'intel', '情报');
    this.hpCells = h('div.hpbar', Array.from({ length: 20 }, () => h('i')));
    this.rHp = res('hp', 'integrity', '中枢完整度', this.hpCells);
    const resources = h('div.resources.panel', this.rCompute.node, this.rIntel.node, this.rHp.node);

    this.speedBtns = [1, 2, 3].map((k) => h('button.btn', { onclick: () => s.setSpeed(k), title: `${k} 倍速 [Tab 切换]` }, `${k}×`));
    this.pauseBtn = h('button.btn.square', { onclick: () => s.togglePause(), title: '暂停 / 继续 [空格]' });
    this.muteBtn = h('button.btn.square', { onclick: () => s.app.toggleMute(), title: '静音 [M]' });
    const controls = h('div.controls.panel',
      this.pauseBtn, h('div.speed', { style: { display: 'flex', gap: '0.25rem' } }, this.speedBtns), h('div.sep'),
      h('button.btn.square.demo-hide', { onclick: () => s.controller.resetCamera(), title: '返回全图视角 [Home]', html: icon('camera') }),
      h('button.btn.square.demo-hide', { onclick: () => s.app.openCodex(), title: '手册与威胁档案 [B]', html: icon('book') }),
      this.muteBtn,
      h('button.btn.square.demo-hide', { onclick: () => s.app.openPause(), title: '菜单 [Esc]', html: icon('menu') }));
    this.el.append(h('div.topbar', mission, resources, controls));
  }

  buildLeft() {
    const s = this.session;
    this.forecastBody = h('div.body');
    this.waveBtn = h('button.btn.primary.callwave', { onclick: () => s.callWave() });
    this.forecastTitle = h('span.code');
    const forecast = h('div.panel.forecast', h('div.phead', h('h3', { html: `${icon('wave')} 流量预报` }), this.forecastTitle), this.forecastBody);
    this.logBody = h('div.body');
    const logbox = h('div.panel.logbox', h('div.phead', h('h3', { html: `${icon('log')} 系统日志` }), h('span.code', 'SYSLOG')), this.logBody);
    this.el.append(h('div.leftcol', forecast, logbox));
  }

  buildDock() {
    const dock = h('div.dock');
    for (const group of ROLE_GROUPS) {
      const cards = group.towers.map((type) => this.towerCard(type));
      dock.append(h('div.group.panel', h('header', h('span', group.name), h('span', group.code)), h('div.cards', cards)));
    }
    const items = ITEM_ORDER.map((id) => this.itemCard(id));
    dock.append(h('div.group.panel', h('header', h('span', '应急道具'), h('span', 'ITEM')), h('div.cards', items)));
    this.el.append(dock);
  }

  towerCard(type) {
    const def = TOWERS[type];
    const cost = h('div.cost', h('span.c', { html: `${icon('compute')}${def.cost}` }), def.nodeIntel && def.places.length === 1 ? h('span.i', { html: `${icon('intel')}${def.nodeIntel}` }) : null);
    const card = h('div.card', {
      'data-tower': type,
      onpointerdown: (e) => this.session.controller.cardDown(e, { kind: 'tower', type }),
      onpointerenter: (e) => this.showTip(e.currentTarget, this.towerTip(type)),
      onpointerleave: () => this.hideTip(),
    },
    h('span.key', def.hotkey), h('img', { src: this.portraits[portraitKey(type)], alt: def.name, draggable: 'false' }),
    h('div.name', def.name), h('div.meta', placesText(type)), cost);
    this.cards[type] = { card, cost };
    return card;
  }

  itemCard(id) {
    const def = ITEMS[id];
    const res = def.cost.compute ? 'compute' : 'intel';
    const cost = h('div.cost', h(`span.${res === 'compute' ? 'c' : 'i'}`, { html: `${icon(res)}${def.cost[res]}` }));
    const coolText = h('span'), coolFill = h('i');
    const cool = h('div.cool.hidden', coolFill, coolText);
    const short = { isolator: '直通节点', downgrade: '3×3 链路', backup: '一座友塔' }[id];
    const card = h('div.card.item', {
      'data-item': id,
      onpointerdown: (e) => this.session.controller.cardDown(e, { kind: 'item', type: id }),
      onpointerenter: (e) => this.showTip(e.currentTarget, this.itemTip(id)),
      onpointerleave: () => this.hideTip(),
    },
    h('span.key', def.hotkey), h('div.big-ico', { html: icon(id) }),
    h('div.name', def.name), h('div.meta', `${short} · ${def.cd}s`), cost, cool);
    this.itemCards[id] = { card, cool, coolText, coolFill };
    return card;
  }

  // ------------------------------------------------------------ tooltips
  towerTip(type) {
    const def = TOWERS[type];
    return [
      h('h5', h('span', def.name), h('span.muted', `${def.role} · [${def.hotkey}]`)),
      h('p', def.desc),
      h('dl', statRows(type).map(([k, v]) => [h('dt', k), h('dd', v)])),
      def.skill ? h('p', h('b', `技能「${def.skill.name}」`), `（冷却 ${def.skill.cd}s）${def.skill.desc}`) : null,
      def.places.includes('node') ? h('p.warnline', `部署到交换节点时额外消耗 ${def.nodeIntel} 情报，并改变入侵路线。`) : null,
      def.branches ? h('p.muted', `可二选一升级：${Object.values(def.branches).map((b) => b.name).join(' / ')}`) : def.upgrade ? h('p.muted', `可升级：${def.upgrade.name}`) : null,
    ];
  }

  itemTip(id) {
    const def = ITEMS[id];
    const cost = def.cost.compute ? `${def.cost.compute} 算力` : `${def.cost.intel} 情报`;
    return [
      h('h5', h('span', def.name), h('span.muted', `道具 · [${def.hotkey}]`)),
      h('p', def.desc),
      h('dl', h('dt', '作用对象'), h('dd', def.target), h('dt', '消耗'), h('dd', cost), h('dt', '冷却'), h('dd', `${def.cd} 秒`)),
      h('p.muted', '拖到目标上释放，放下前可看到范围与路线变化。'),
    ];
  }

  showTip(anchor, content) {
    if (this.session.controller?.busy()) return;
    clear(this.tooltip).append(...content.filter(Boolean));
    this.tooltip.classList.remove('hidden');
    const a = anchor.getBoundingClientRect(), t = this.tooltip.getBoundingClientRect();
    this.tooltip.style.left = `${Math.max(8, Math.min(innerWidth - t.width - 8, a.left + a.width / 2 - t.width / 2))}px`;
    this.tooltip.style.top = `${Math.max(8, a.top - t.height - 12)}px`;
  }

  hideTip() { this.tooltip.classList.add('hidden'); }

  setHint(html) {
    toggle(this.hint, 'hidden', !html);
    if (html) setHTML(this.hint, html);
  }

  setActiveCard(spec) {
    for (const [t, c] of Object.entries(this.cards)) toggle(c.card, 'active', spec?.kind === 'tower' && spec.type === t);
    for (const [t, c] of Object.entries(this.itemCards)) toggle(c.card, 'active', spec?.kind === 'item' && spec.type === t);
  }

  // ------------------------------------------------------------ prompts
  log(text, tone = '') {
    const t = fmtTime(this.session.game.time);
    // a burst of identical lines collapses into one with a counter
    const last = this.logBody.lastChild;
    if (last && last.dataset.text === text) {
      last.dataset.n = +(last.dataset.n || 1) + 1;
      last.replaceChildren(h('i', t), `${text} ×${last.dataset.n}`);
      return;
    }
    const line = h(`div.logline${tone ? `.${tone}` : ''}`, { title: text, 'data-text': text }, h('i', t), text);
    this.logBody.append(line);
    while (this.logBody.childElementCount > 8) this.logBody.firstChild.remove();
  }

  showBanner(title, sub, tone = '') {
    const node = h(`div${tone ? `.${tone}` : ''}`, h('b', title), h('span', sub));
    clear(this.banner).append(node);
    this.later(() => node.remove(), 2900);
  }

  notice(text, tone = '') {
    const now = this.t;
    if (now - (this.noticeTimes.get(text) ?? -1e4) < 0.9) return;
    this.noticeTimes.set(text, now);
    const node = h(`div${tone ? `.${tone}` : ''}`, { html: icon(tone === 'info' ? 'check' : 'warning') });
    node.append(text);
    this.notices.append(node);
    while (this.notices.childElementCount > 3) this.notices.firstChild.remove();
    this.later(() => node.classList.add('out'), 2100);
    this.later(() => node.remove(), 2550);
  }

  threatToast(type) {
    const d = ENEMIES[type];
    const node = h('div.newthreat.panel', { title: '点击关闭' },
      h('img', { src: this.portraits[portraitKey(type)], alt: d.name }),
      h('div', h('div.k', `新威胁 · ${d.threat}`), h('b', d.name), h('p', COUNTERS[type])));
    node.addEventListener('click', () => node.remove());
    this.toasts.append(node);
    while (this.toasts.childElementCount > 2) this.toasts.firstChild.remove();
    this.later(() => node.classList.add('out'), 7600);
    this.later(() => node.remove(), 8100);
  }

  nodeName(tile) {
    const g = this.session.game;
    return g.map.nodeNames[`${g.tx(tile)},${g.tz(tile)}`] || `节点 ${g.tx(tile)}-${g.tz(tile)}`;
  }

  handle(events) {
    const game = this.session.game;
    const map = game.map;
    const towerName = (type) => TOWERS[type]?.name || type;
    for (const ev of events) {
      switch (ev.type) {
        case 'wave': {
          const f = game.forecast(ev.wave - 1) || {};
          const parts = Object.entries(f).map(([k, t]) => `${k} ${Object.entries(t).map(([e, n]) => `${ENEMIES[e].name}×${n}`).join(' ')}`);
          this.log(`第 ${ev.wave} 波接入：${parts.join(' ｜ ')}`, ev.boss ? 'bad' : '');
          if (ev.boss) this.showBanner(`⚠ 高级威胁入侵 · ${ENEMIES[ev.boss].name}`, ENEMIES[ev.boss].threat, 'red');
          else if (ev.flood) this.showBanner('洪峰预警', '三个入口同时涌入大量流量', 'amber');
          else this.showBanner(`第 ${ev.wave} 波`, ev.wave === 1 ? '流量接入，防线启动' : `波次奖励 +${ECON.waveBonus + ECON.waveBonusPer * (ev.wave - 1)} 算力 · +${ECON.waveIntel} 情报`);
          break;
        }
        case 'newThreat':
          this.threatToast(ev.enemy);
          this.log(`新威胁特征：${ENEMIES[ev.enemy].name}（入口 ${ev.entry}）`, 'warn');
          break;
        case 'reroute': {
          const names = ev.changes.map((c) => `${c.entry} ${map.entries[c.entry].name}`);
          this.log(`路由收敛：${names.join('、')} 改道`, 'warn');
          break;
        }
        case 'isolate': this.log(`节点「${this.nodeName(ev.tile)}」已隔离（${ev.by === 'isolator' ? '应急隔离器' : towerName(ev.by)}）`, 'good'); break;
        case 'restore':
          this.log(`节点「${this.nodeName(ev.tile)}」旁路直通${ev.why === 'expired' ? '（隔离器到期）' : ev.why === 'destroyed' ? '（隔离器被冲毁）' : ''}`, 'warn');
          break;
        case 'towerDestroyed': this.log(`设备损毁：${towerName(ev.tower)}${ev.onNode ? ` @ ${this.nodeName(ev.tile)}` : ''}`, 'bad'); break;
        case 'failClosed': this.log('网闸进入失效闭锁，剩余 6 秒', 'bad'); break;
        case 'leak':
          this.log(`中枢受损：${ENEMIES[ev.enemy].name} 突破，完整度 -${ev.amount}`, 'bad');
          this.flashRes(this.rHp.node);
          break;
        case 'encrypt': { const tw = game.towerById(ev.id); if (tw) this.log(`${towerName(tw.type)} 被加密`, 'bad'); break; }
        case 'replicate': if (!this.saidReplicate) { this.saidReplicate = true; this.log('蠕虫经直通节点完成复制', 'warn'); } break;
        case 'payload': this.log('伪装载荷释放，周边设备受损', 'bad'); break;
        case 'boss': this.log(`检测到高级威胁「${ENEMIES[ev.boss].name}」于入口 ${ev.entry}`, 'bad'); break;
        case 'phase': {
          const texts = {
            boss_wankui: { 2: ['蠕虫群释放', '万傀裂解出傀儡节点'], 3: ['僵尸网络过载', '更大规模的蠕虫群'] },
            boss_mirage: { 2: ['路由风暴', '附近设备护盾将被剥离削弱'] },
            boss_shadow: { 2: ['提权完成', '装甲强化（远程伤害 -40%），开始投放木马'], 3: ['破坏阶段', '将锁死前方运维环段'] },
          };
          const [t, sub] = texts[ev.boss]?.[ev.phase] || ['阶段变化', ''];
          this.showBanner(`${ENEMIES[ev.boss].name} · ${t}`, sub, 'red');
          this.log(`${ENEMIES[ev.boss].name} 进入阶段 ${ev.phase}：${t}`, 'bad');
          break;
        }
        case 'bossWarn': {
          const what = ev.kind === 'surge' ? '洪峰蓄力' : ev.kind === 'blackhole' ? '伪路由注入中' : '即将锁死链路';
          this.log(`预警：${what}`, 'bad');
          if (ev.kind !== 'surge') this.notice(`预警：${what}，路线即将改变`);
          break;
        }
        case 'cut': this.showBanner(ev.kind === 'blackhole' ? '路由黑洞' : '链路锁死', '全部入侵路线重新收敛', 'red'); break;
        case 'mend': this.log('链路恢复，路由重新收敛', 'good'); break;
        case 'downgradeEnd': this.log('协议降级结束'); break;
        case 'bossDown':
          this.showBanner(`威胁已清除 · ${ENEMIES[ev.boss].name}`, '继续清理残余流量', '');
          this.log(`高级威胁「${ENEMIES[ev.boss].name}」已清除`, 'good');
          break;
        case 'refused': this.notice(ev.reason); break;
        case 'bonus': this.notice(`提前应战奖励 +${ev.amount} 算力`, 'info'); break;
        case 'intel': this.log(`持续隔离取得情报 +${ev.amount}`, 'good'); this.flashRes(this.rIntel.node); break;
        case 'item': this.log(`使用道具：${ITEMS[ev.item].name}`, 'good'); break;
        case 'skill': this.log(ev.skill === 'trap' ? `蜜罐诱捕 ${ev.targets.length} 个进程` : `冗余切换：为 ${ev.targets.length} 座设备套盾`, 'good'); break;
        case 'upgrade': { const tw = game.towerById(ev.id); if (tw) this.log(`${towerName(tw.type)} 升级：${towerStats(tw.type, 2, tw.branch).upName || (tw.branch ? TOWERS[tw.type].branches[tw.branch].name : TOWERS[tw.type].upgrade.name)}`, 'good'); break; }
        default:
      }
    }
  }

  flashRes(node) {
    node.classList.remove('flash');
    void node.offsetWidth;
    node.classList.add('flash');
  }

  // ------------------------------------------------------------ forecast
  updateForecast() {
    const g = this.session.game;
    const k = g.waveIndex;
    // a demonstration has no next wave: list what is on the field instead
    const live = this.session.mode === 'demo';
    const f = live ? this.onField() : g.forecast(k);
    const remain = {};
    for (const s of g.spawnQueue) remain[s.entry] = (remain[s.entry] || 0) + 1;
    const sig = `${k}|${g.waveState}|${JSON.stringify(remain)}|${live ? JSON.stringify(f) : ''}|${Object.values(g.routes).map((r) => r[r.length - 1]).join()}`;
    if (sig !== this.fcSig) {
      this.fcSig = sig;
      clear(this.forecastBody);
      setText(this.forecastTitle, live ? '场上进程' : f ? `下一波 ${k + 1}/${g.totalWaves}` : '末波进行中');
      for (const [key, info] of Object.entries(g.map.entries)) {
        const end = g.routes[key][g.routes[key].length - 1];
        const exit = Object.entries(g.grid.exits).find(([, t]) => t === end)?.[0];
        const list = f?.[key] ? Object.entries(f[key]) : [];
        const threats = list.map(([type, n]) => {
          const d = ENEMIES[type];
          return h(`div.threat${d.boss ? '.boss' : ''}`, {
            onpointerenter: (e) => this.showTip(e.currentTarget, [h('h5', h('span', d.name), h('span.muted', d.threat)), h('p', d.desc), h('p.warnline', `对策：${COUNTERS[type]}`)]),
            onpointerleave: () => this.hideTip(),
          }, h('img', { src: this.portraits[portraitKey(type)], alt: d.name }), h('b', `×${n}`));
        });
        this.forecastBody.append(h('div.entry', { style: { 'border-color': ROUTE_CSS[key] } },
          h('header', h('span', { style: { color: ROUTE_CSS[key] } }, `${key} ${info.name}`), h('span', `→ ${exit ? g.map.exits[exit].name : '—'}`)),
          h('div.threats', threats.length ? threats : h('span.quiet', f ? '下一波无流量' : '—'), remain[key] ? h('span.quiet', `本波待接入 ${remain[key]}`) : null)));
      }
      if (!live && f && isSurgeWave(g.map.waves[k])) this.forecastBody.append(h('div.quiet', { style: { color: 'var(--amber)' } }, '⚠ 下一波为洪峰：三路同时大量接入'));
      this.forecastBody.append(this.waveBtn);
    }
    let label, disabled = false, urge = false;
    if (g.waveState === 'prep') { label = `开始接入流量 <span class="key">N</span>`; urge = true; }
    else if (g.waveState === 'between') {
      const bonus = Math.floor(g.countdown * ECON.earlyBonus);
      label = `呼叫下一波 <span class="key">N</span> <small>${Math.ceil(g.countdown)}s · 奖励 +${bonus}</small>`;
    } else { label = g.waveIndex >= g.totalWaves ? '最后一波，守住！' : `第 ${g.waveIndex} 波接入中…`; disabled = true; }
    setHTML(this.waveBtn, label);
    if (this.waveBtn.disabled !== disabled) this.waveBtn.disabled = disabled;
    toggle(this.waveBtn, 'urge', urge);
  }

  onField() {
    const out = {};
    for (const e of this.session.game.enemies) {
      if (e.dead) continue;
      const list = (out[e.entry] ||= {});
      list[e.type] = (list[e.type] || 0) + 1;
    }
    return out;
  }

  // ------------------------------------------------------------ inspector
  select(sel) {
    this.selection = sel;
    this.inspSig = null;
    this.removeArmed = false;
    if (!sel) this.inspector.classList.add('hidden');
    else this.updateInspector();
  }

  updateInspector() {
    const sel = this.selection;
    if (!sel) return;
    const g = this.session.game;
    let sig, build, live;
    if (sel.towerId != null) {
      const tw = g.towerById(sel.towerId);
      if (!tw) return this.session.controller.deselect();
      sig = `t${tw.id}:${tw.level}:${tw.branch}:${this.removeArmed}`;
      build = () => this.buildTowerPanel(tw);
    } else if (sel.enemyId != null) {
      const e = g.enemyById(sel.enemyId);
      if (!e) return this.session.controller.deselect();
      sig = `e${e.id}:${e.revealed}:${e.phase}`;
      build = () => this.buildEnemyPanel(e);
    } else {
      const tile = sel.tile;
      const tw = g.towerAt(tile);
      if (tw) { this.selection = { towerId: tw.id, tile }; return this.updateInspector(); }
      const iso = g.isolatorAt(tile);
      sig = `n${tile}:${!!iso}:${g.holes.some((x) => x.tiles.includes(tile))}:${g.nodeCd.has(tile)}`;
      build = () => this.buildTilePanel(tile);
    }
    if (sig !== this.inspSig) {
      this.inspSig = sig;
      this.inspector.classList.remove('hidden');
      clear(this.inspector);
      this.live = build();
    }
    live = this.live;
    live?.();
  }

  panelShell(title, code, body) {
    this.inspector.append(
      h('div.phead', h('h3', title), h('button.btn.square', { style: { 'min-height': '1.7rem', width: '1.9rem' }, onclick: () => this.session.controller.deselect(), html: icon('close'), title: '取消选择 [Esc]' })),
      h('div.body', body));
  }

  meter(label) {
    const value = h('span.num'), fill = h('div.fill'), shield = h('div.shield');
    const node = h('div.meter', h('header', h('span', label), value), h('div.track', fill, shield));
    return { node, set(hp, max, sh, color) { setText(value, `${Math.ceil(hp)} / ${max}${sh > 0 ? `  +${Math.ceil(sh)} 盾` : ''}`); setStyle(fill, 'width', `${(100 * Math.max(0, hp)) / max}%`); setStyle(fill, 'background', color); setStyle(shield, 'width', `${Math.min(100, (100 * sh) / 180)}%`); } };
  }

  buildTowerPanel(tw) {
    const s = this.session, g = s.game;
    const def = TOWERS[tw.type];
    const upName = tw.level >= 2 ? (tw.branch ? def.branches[tw.branch].name : def.upgrade.name) : null;
    const hp = this.meter('耐久');
    const status = h('div.tags');
    const body = [
      h('div.top', h('img', { src: this.portraits[portraitKey(tw.type, tw.level, tw.branch)], alt: def.name }),
        h('div', h('h4', def.name), h('div.tags', h('span.tag', def.role), h(`span.tag${tw.level >= 2 ? '.gold' : ''}`, `L${tw.level}${upName ? ` · ${upName}` : ''}`), tw.onNode ? h('span.tag.red', '节点隔离中') : null), status)),
      hp.node,
      h('div.stats', statRows(tw.type, tw.level, tw.branch).slice(1).map(([k, v]) => h('div', k, h('b', v)))),
      h('p.desc', tw.level >= 2 ? (tw.branch ? def.branches[tw.branch].desc : def.upgrade.desc) : def.desc),
    ];
    const actions = h('div.actions');
    const upgradeBtns = [];
    for (const opt of g.upgradeInfo(tw)) {
      const c = h('span.c', { html: `${icon('compute')}${opt.cost}` });
      const i = opt.intel ? h('span.i', { html: `${icon('intel')}${opt.intel}` }) : null;
      const btn = h('button.btn.gold.upg', { onclick: () => s.act(() => g.upgrade(tw.id, opt.branch)) },
        h('header', h('span', { html: `${icon('upgrade')} ${opt.name}` }), h('span.cost', c, i)), h('p', opt.desc));
      upgradeBtns.push({ btn, c, i, opt });
      actions.append(btn);
    }
    if (g.upgradeInfo(tw).length > 1) actions.prepend(h('div.muted', { style: { 'font-size': '0.74rem' } }, '分支二选一，选定后不可更换 [U / I]'));
    let skillBtn = null, skillLabel = null;
    if (def.skill) {
      skillLabel = h('span');
      skillBtn = h('button.btn.primary', { 'data-role': 'skill', onclick: () => s.act(() => g.useSkill(tw.id)), title: def.skill.desc, html: icon('skill') });
      skillBtn.append(skillLabel);
      actions.append(skillBtn, h('p.desc', { style: { 'margin-top': '0' } }, def.skill.desc));
    }
    const refund = refundOf(tw);
    const removeBtn = h('button.btn.danger', {
      onclick: () => s.controller.requestRemove(tw.id),
      onpointerenter: () => s.controller.previewRemoval(tw.id),
      onpointerleave: () => s.controller.previewRemoval(null),
      html: `${icon('remove')} ${this.removeArmed ? '再次点击确认拆除' : `拆除（返还 ${refund} 算力）`}`,
    });
    actions.append(removeBtn);
    body.push(actions);
    this.panelShell('设备详情', 'DEVICE', body);
    return () => {
      const t = g.towerById(tw.id);
      if (!t) return;
      hp.set(t.hp, t.maxHp, t.shield, t.hp / t.maxHp > 0.6 ? 'var(--teal)' : t.hp / t.maxHp > 0.3 ? 'var(--amber)' : 'var(--red)');
      const tags = [];
      if (t.encT > 0) tags.push(`<span class="tag pink" title="${STATUS_TEXT.encrypted.desc}">加密 ${t.encT.toFixed(1)}s</span>`);
      if (t.shield > 0) tags.push(`<span class="tag cyan">护盾 ${Math.ceil(t.shieldT)}s</span>`);
      if (t.wreckT > 0) tags.push(`<span class="tag red">失效闭锁 ${t.wreckT.toFixed(1)}s</span>`);
      if (t.blocked.length) tags.push(`<span class="tag">拦截中 ${t.blocked.length}</span>`);
      if (t.healing.length) tags.push('<span class="tag cyan">修复中</span>');
      setHTML(status, tags.join(''));
      for (const u of upgradeBtns) {
        toggle(u.c, 'short', g.compute < u.opt.cost);
        if (u.i) toggle(u.i, 'short', g.intel < u.opt.intel);
        u.btn.style.opacity = g.compute < u.opt.cost || g.intel < u.opt.intel ? '0.6' : '1';
      }
      if (skillBtn) {
        const targets = def.skill.id === 'trap' ? g.trapTargets(t).length : null;
        const off = t.skillCd > 0 || t.encT > 0 || targets === 0;
        if (skillBtn.disabled !== off) skillBtn.disabled = off;
        setText(skillLabel, t.encT > 0 ? `${def.skill.name}（已加密）` : t.skillCd > 0 ? `${def.skill.name}  ${Math.ceil(t.skillCd)}s` : targets === 0 ? `${def.skill.name}（暂无被诱目标）` : `释放「${def.skill.name}」${targets ? ` · ${targets} 个目标` : ''} [E]`);
      }
    };
  }

  buildEnemyPanel(e) {
    const g = this.session.game;
    const disguised = e.type === 'trojan' && !e.revealed;
    const d = e.def;
    const hp = this.meter('耐久');
    const status = h('div.tags');
    const target = h('b');
    const body = [
      h('div.top', disguised ? h('div', { style: { width: '5.2rem', height: '5.2rem', display: 'flex', 'align-items': 'center', 'justify-content': 'center', color: 'var(--muted)' }, html: icon('eye') }) : h('img', { src: this.portraits[portraitKey(e.type)], alt: d.name }),
        h('div', h('h4', disguised ? '封装数据包' : d.name), h('div.tags', h('span.tag.red', disguised ? '来源不明' : d.threat), e.clone ? h('span.tag', '复制体') : null, e.flying ? h('span.tag.cyan', '空中') : h('span.tag', '地面')), status)),
      hp.node,
      h('div.stats', h('div', '来自', h('b', `入口 ${e.entry} ${g.map.entries[e.entry].name}`)), h('div', '目标', target), h('div', '突破损失', h('b', `-${d.leak}`)), h('div', '占用阻挡', h('b', d.weight || '无法阻挡'))),
      h('p.desc', disguised ? '外观与正常业务流量一致。沙箱检测、旧链路或阻挡可以让它现形。' : d.desc),
      disguised ? null : h('p.desc', { style: { color: 'var(--amber)' } }, `对策：${COUNTERS[e.type]}`),
    ];
    this.panelShell('进程分析', 'PROCESS', body);
    return () => {
      const o = g.enemyById(e.id);
      if (!o) return;
      hp.set(o.hp, o.maxHp, o.shield, '#ff3d6e');
      const tags = [];
      if (o.shield > 0) tags.push('<span class="tag gold">护壳</span>');
      if (g.isHidden(o)) tags.push(`<span class="tag">${o.boss ? '潜伏' : '伪装'}</span>`);
      if (o.slowT > 0) tags.push('<span class="tag cyan">限速</span>');
      if (o.trapT > 0) tags.push('<span class="tag gold">诱捕</span>');
      if (o.tagT > 0) tags.push('<span class="tag gold">追踪标记 +50%</span>');
      if (o.blockedBy) tags.push('<span class="tag">被阻挡</span>');
      if (o.lure) tags.push('<span class="tag gold">受蜜罐诱导</span>');
      if (o.seek) tags.push('<span class="tag red">冲击节点</span>');
      if (o.armor) tags.push('<span class="tag red">装甲强化</span>');
      setHTML(status, tags.join(''));
      let exit;
      if (o.flying) exit = Object.entries(g.grid.exits).find(([, t]) => t === o.flight.exit)?.[0];
      else {
        const r = g.routes[o.entry];
        exit = Object.entries(g.grid.exits).find(([, t]) => t === r[r.length - 1])?.[0];
      }
      setText(target, exit ? g.map.exits[exit].name : '—');
    };
  }

  buildTilePanel(tile) {
    const s = this.session, g = s.game;
    const type = g.grid.type[tile];
    const hole = g.holes.find((x) => x.tiles.includes(tile));
    const t = TERRAIN_TEXT[hole ? hole.kind : type] || TERRAIN_TEXT.link;
    const state = h('div.tags');
    const body = [h('h4', type === 'node' ? this.nodeName(tile) : t.name), state, h('p.desc', t.desc)];
    if (type === 'entry') {
      const key = Object.entries(g.grid.entries).find(([, i]) => i === tile)?.[0];
      body.splice(1, 0, h('div.tags', h('span.tag', `入口 ${key} · ${g.map.entries[key].name}`)));
    }
    if (type === 'node') {
      const actions = h('div.actions');
      const quick = (label, ico, spec) => h('button.btn', {
        onclick: () => s.controller.quickIsolate(spec, tile),
        onpointerenter: () => s.controller.previewNode(spec, tile),
        onpointerleave: () => s.controller.previewNode(null),
        html: `${icon(ico)} ${label}`,
      });
      actions.append(
        quick(`部署网闸（${TOWERS.gate.cost} 算力 · ${TOWERS.gate.nodeIntel} 情报）`, 'node', { kind: 'tower', type: 'gate' }),
        quick(`部署防火墙（${TOWERS.firewall.cost} 算力 · ${TOWERS.firewall.nodeIntel} 情报）`, 'integrity', { kind: 'tower', type: 'firewall' }),
        quick(`插入应急隔离器（${ITEMS.isolator.cost.intel} 情报）`, 'isolator', { kind: 'item', type: 'isolator' }));
      body.push(h('p.desc.muted', '悬停按钮可预览隔离后的路线。'), actions);
    } else if (type === 'link' || type === 'legacy') body.push(h('p.desc.muted', '可部署：防火墙、蜜罐。'));
    else if (type === 'platform') body.push(h('p.desc.muted', '可部署：拦截器、沙箱、修复进程。'));
    this.panelShell('地块信息', 'TERRAIN', body);
    return () => {
      if (type !== 'node') return;
      const iso = g.isolatorAt(tile);
      const cd = g.nodeCd.get(tile) || 0;
      setHTML(state, iso ? `<span class="tag cyan">应急隔离中 ${iso.t.toFixed(1)}s · 耐久 ${Math.ceil(iso.hp)}</span>` : hole ? '<span class="tag red">已失效</span>' : cd > 0 ? `<span class="tag gold">复通冷却 ${Math.ceil(cd)}s</span>` : '<span class="tag cyan">直通（可隔离）</span>');
    };
  }

  // ------------------------------------------------------------ frame
  update(dt = 0) {
    const s = this.session, g = s.game;
    this.runTimers(dt);
    setText(this.waveNum, `${g.waveIndex}/${g.totalWaves}`);
    setText(this.waveSub, g.waveState === 'prep' ? '待命' : g.waveState === 'between' ? '波次间隙' : '接入中');
    setText(this.clock, fmtTime(g.time));
    setText(this.rCompute.value, Math.floor(g.compute));
    setText(this.rCompute.small, g.waveState !== 'prep' && g.mode !== 'demo' ? `+${(ECON.income + ECON.incomePerWave * g.waveIndex).toFixed(1)}/s` : '');
    setText(this.rIntel.value, Math.floor(g.intel));
    setText(this.rHp.value, g.integrity);
    setText(this.rHp.small, `/ ${g.maxIntegrity}`);
    if (this.lastHp !== g.integrity) {
      this.lastHp = g.integrity;
      [...this.hpCells.children].forEach((c, i) => toggle(c, 'off', i >= g.integrity));
      toggle(this.rHp.node, 'low', g.integrity <= 7);
    }
    this.speedBtns.forEach((b, i) => toggle(b, 'on', s.speed === i + 1));
    setHTML(this.pauseBtn, icon(s.paused ? 'play' : 'pause'));
    toggle(this.pauseBtn, 'on', s.paused);
    toggle(this.pausedTag, 'hidden', !s.paused || s.menuOpen);
    setHTML(this.muteBtn, icon(s.app.audio.muted ? 'soundOff' : 'soundOn'));
    for (const [type, c] of Object.entries(this.cards)) toggle(c.card, 'poor', g.compute < TOWERS[type].cost);
    for (const [id, c] of Object.entries(this.itemCards)) {
      const def = ITEMS[id];
      const cd = g.itemCd[id];
      toggle(c.cool, 'hidden', cd <= 0);
      if (cd > 0) { setText(c.coolText, Math.ceil(cd)); setStyle(c.coolFill, 'height', `${Math.round((100 * cd) / def.cd)}%`); }
      toggle(c.card, 'poor', (def.cost.compute && g.compute < def.cost.compute) || (def.cost.intel && g.intel < def.cost.intel));
    }
    this.updateForecast();
    this.updateInspector();
  }
}
