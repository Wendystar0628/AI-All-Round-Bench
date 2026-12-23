// 设备手册 (towers, items, terrain, statuses) and 威胁档案 (enemies, bosses),
// with a live model turntable.
import { TOWERS, TOWER_ORDER, ENEMIES, ITEMS, ITEM_ORDER, STATUS_TEXT, TERRAIN_TEXT } from '../sim/data.js';
import { h, clear } from './dom.js';
import { icon } from './icons.js';
import { Turntable, portraitKey } from './portraits.js';
import { statRows, enemyRows, placesText, COUNTERS } from './info.js';

const ENEMY_KEYS = ['worm', 'flood', 'trojan', 'ransom', 'hotspot', 'packer'];
const BOSS_KEYS = ['boss_wankui', 'boss_mirage', 'boss_shadow'];
const BOSS_PHASES = {
  boss_wankui: ['阶段一 · 主控', '阶段二 · 裂解', '阶段三 · 过载'],
  boss_mirage: ['阶段一 · 欺骗', '阶段二 · 风暴'],
  boss_shadow: ['潜伏', '提权', '破坏'],
};
const TACTICS = {
  firewall: '放在路线汇合处的链路上最划算；放到节点上就同时改道，配修复进程能长期顶住。',
  honeypot: '放在塔群前的链路上替它们吸引火力；加密锁优先打它，而它不会被加密。',
  gate: '只想改变敌人走向时用它：便宜、厚实。记得它没有还手能力。',
  interceptor: '朝向决定价值：顺着长直链路放贯穿磁轨，对着拐角密集处放压制限速。空中目标只能靠它。',
  sandbox: '放在两路汇流点旁收益最高；它是发现木马与潜伏首领的手段。',
  repair: '放在节点塔与蜜罐旁。冗余切换留给洪峰撞击和群体加密。',
};

export class Codex {
  constructor(app, { tab = 'device', entry = null } = {}) {
    this.app = app;
    this.tab = tab;
    this.entry = entry;
    this.turntable = new Turntable();
    let dragX = null;
    this.turntable.canvas.addEventListener('pointerdown', (e) => { dragX = e.clientX; this.turntable.canvas.setPointerCapture(e.pointerId); });
    this.turntable.canvas.addEventListener('pointermove', (e) => { if (dragX != null) { this.turntable.drag(dragX - e.clientX); dragX = e.clientX; } });
    this.turntable.canvas.addEventListener('pointerup', () => { dragX = null; this.turntable.auto = true; });
    this.list = h('div.list');
    this.detail = h('div.detail');
    this.tabBtns = [
      h('button.btn', { onclick: () => this.setTab('device'), html: `${icon('book')} 设备手册` }),
      h('button.btn', { onclick: () => this.setTab('threat'), html: `${icon('warning')} 威胁档案` }),
    ];
    this.el = h('div.modal', { onclick: (e) => { if (e.target === this.el) app.closeModal(); } },
      h('div.book.panel',
        h('div.tabs', this.tabBtns, h('button.btn.square', { onclick: () => app.closeModal(), html: icon('close'), title: '关闭 [Esc]' })),
        h('div.cols', this.list, this.detail)));
    this.setTab(tab, entry);
    let last = performance.now();
    const loop = (now) => {
      if (!this.el.isConnected && this.started) return;
      this.started = this.el.isConnected;
      this.turntable.update(Math.min(0.05, (now - last) / 1000));
      last = now;
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.turntable.studio?.renderer.dispose();
    this.turntable.studio?.renderer.forceContextLoss();
    this.el.remove();
  }

  groups() {
    if (this.tab === 'device') {
      return [
        ['防御设备', TOWER_ORDER.map((id) => ({ id: `tower:${id}`, name: TOWERS[id].name, img: portraitKey(id) }))],
        ['应急道具', ITEM_ORDER.map((id) => ({ id: `item:${id}`, name: ITEMS[id].name, ico: id }))],
        ['网络规则', [{ id: 'doc:terrain', name: '地形与节点', ico: 'node' }, { id: 'doc:status', name: '战场状态', ico: 'heart' }]],
      ];
    }
    return [
      ['常见威胁', ENEMY_KEYS.map((id) => ({ id: `enemy:${id}`, name: ENEMIES[id].name, img: portraitKey(id) }))],
      ['高级威胁', BOSS_KEYS.map((id) => ({ id: `enemy:${id}`, name: ENEMIES[id].name, img: portraitKey(id) }))],
    ];
  }

  setTab(tab, entry = null) {
    this.tab = tab;
    this.tabBtns.forEach((b, i) => b.classList.toggle('on', (i === 0) === (tab === 'device')));
    clear(this.list);
    this.rows = {};
    for (const [title, rows] of this.groups()) {
      this.list.append(h('h6', title));
      for (const r of rows) {
        const node = h('button.entryrow', { onclick: () => this.open(r.id), 'data-entry': r.id },
          r.img ? h('img', { src: this.app.portraits[r.img], alt: '' }) : h('span', { html: icon(r.ico) }), r.name);
        this.rows[r.id] = node;
        this.list.append(node);
      }
    }
    this.open(entry && this.rows[entry] ? entry : Object.keys(this.rows)[0]);
  }

  stats(rows) { return h('div.stats', rows.map(([k, v]) => h('div', k, h('b', v)))); }

  stage(kind, type, variants) {
    const bar = h('div.variants');
    variants.forEach((v, i) => {
      const b = h(`button.btn${i === 0 ? '.on' : ''}`, {
        onclick: () => {
          [...bar.children].forEach((c) => c.classList.toggle('on', c === b));
          this.turntable.show(kind, type, v.level, v.branch, v.state);
        },
      }, v.label);
      bar.append(b);
    });
    this.turntable.show(kind, type, variants[0].level, variants[0].branch, variants[0].state);
    return h('div.stage', this.turntable.canvas, variants.length > 1 ? bar : null, h('div.muted', { style: { 'font-size': '0.72rem' } }, '拖动可旋转模型'));
  }

  open(id) {
    this.entry = id;
    for (const [k, n] of Object.entries(this.rows)) n.classList.toggle('on', k === id);
    const [kind, key] = id.split(':');
    clear(this.detail);
    this.detail.scrollTop = 0;
    if (kind === 'tower') this.openTower(key);
    else if (kind === 'enemy') this.openEnemy(key);
    else if (kind === 'item') this.openItem(key);
    else this.openDoc(key);
  }

  openTower(id) {
    const def = TOWERS[id];
    const variants = [{ label: '基础型', level: 1, branch: null }];
    const upgrades = def.branches ? Object.entries(def.branches) : def.upgrade ? [[null, def.upgrade]] : [];
    for (const [branch, u] of upgrades) variants.push({ label: u.name, level: 2, branch });
    const info = h('div.info',
      h('h4', def.name, h('small', def.en)),
      h('div.tags', h('span.tag.cyan', def.role), h('span.tag', `部署：${placesText(id)}`), h('span.tag.gold', `${def.cost} 算力${def.nodeIntel ? ` · 节点另需 ${def.nodeIntel} 情报` : ''}`), h('span.tag', `快捷键 ${def.hotkey}`)),
      h('p', { style: { 'margin-top': '0.6rem' } }, def.desc),
      this.stats(statRows(id)),
      def.skill ? [h('h5', `主动技能 · ${def.skill.name}`), h('p', `${def.skill.desc} 冷却 ${def.skill.cd} 秒。`)] : null,
      upgrades.map(([branch, u]) => [
        h('h5', `${def.branches ? '分支' : '升级'} · ${u.name}（${u.cost} 算力${u.intel ? ` · ${u.intel} 情报` : ''}）`),
        h('p', u.desc),
        this.stats(statRows(id, 2, branch)),
      ]),
      h('h5', '战术建议'), h('p', TACTICS[id]));
    this.detail.append(this.stage('tower', id, variants), info);
  }

  openEnemy(id) {
    const def = ENEMIES[id];
    const phases = BOSS_PHASES[id];
    const variants = phases ? phases.map((label, i) => ({ label, level: 1, branch: null, state: { bossPhase: i + 1 } }))
      : id === 'trojan' ? [{ label: '伪装形态', level: 1, state: { revealed: false, revealedAge: 0 } }, { label: '显形形态', level: 1, state: { revealed: true, revealedAge: 9 } }]
        : [{ label: '标准', level: 1 }];
    const info = h('div.info',
      h('h4', def.name, h('small', def.en)),
      h('div.tags', h('span.tag.red', def.threat), def.boss ? h('span.tag.gold', '首领') : null, def.flying ? h('span.tag.cyan', '空中') : h('span.tag', '地面'), def.stealth ? h('span.tag', '伪装') : null),
      h('p', { style: { 'margin-top': '0.6rem' } }, def.desc),
      this.stats(enemyRows(id)),
      h('h5', '处置对策'), h('p', COUNTERS[id]));
    this.detail.append(this.stage('enemy', id, variants), info);
  }

  openItem(id) {
    const def = ITEMS[id];
    const cost = def.cost.compute ? `${def.cost.compute} 算力` : `${def.cost.intel} 情报`;
    const rows = [['消耗', cost], ['冷却', `${def.cd}s`]];
    if (def.dur) rows.push(['持续', `${def.dur}s`]);
    if (def.hp) rows.push(['耐久', def.hp]);
    if (def.heal) rows.push(['恢复生命', `${Math.round(def.heal * 100)}%`]);
    if (def.radius) rows.push(['范围', '3×3']);
    this.detail.append(
      h('div.stage', h('div.turntable', { style: { display: 'flex', 'align-items': 'center', 'justify-content': 'center', color: 'var(--violet)' }, html: icon(id).replace('class="ico ', 'style="width:11rem;height:11rem;stroke-width:1" class="ico ') })),
      h('div.info', h('h4', def.name, h('small', def.en)), h('div.tags', h('span.tag.cyan', '应急道具'), h('span.tag', `目标：${def.target}`), h('span.tag', `快捷键 ${def.hotkey}`)), h('p', { style: { 'margin-top': '0.6rem' } }, def.desc), this.stats(rows),
        h('h5', '使用方式'), h('p', '把卡牌拖到目标上，或按快捷键后单击目标。放下前会显示作用范围与各入口的新路线。')));
  }

  openDoc(key) {
    const block = (title, desc, color) => h('div', h('h5', { style: color ? { color } : {} }, title), h('p', desc));
    if (key === 'terrain') {
      this.detail.append(
        h('div.info', ['link', 'legacy', 'node', 'platform', 'obstacle'].map((k) => block(TERRAIN_TEXT[k].name, TERRAIN_TEXT[k].desc))),
        h('div.info', ['gap', 'entry', 'exit', 'blackhole', 'lock'].map((k) => block(TERRAIN_TEXT[k].name, TERRAIN_TEXT[k].desc)),
          block('路由收敛', '任何隔离、复通、黑洞、锁死或协议降级都会让全部入口路线同时更新，场上地面敌人从当前位置重新选路。任何改动都不会让入口或敌人无路可走。')));
    } else {
      const entries = Object.values(STATUS_TEXT);
      this.detail.append(
        h('div.info', entries.slice(0, 3).map((s) => block(s.name, s.desc, s.color))),
        h('div.info', entries.slice(3).map((s) => block(s.name, s.desc, s.color)), block('阻挡', '阻挡让敌人停下交战，不改变道路通行状态；超过容量的敌人照常通过。被阻挡的敌人攻击阻挡它的塔。')));
    }
  }
}
