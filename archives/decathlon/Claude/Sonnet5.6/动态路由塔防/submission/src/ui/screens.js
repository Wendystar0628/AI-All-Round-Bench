// Full-screen menus and dialogs: title, level select, pause, settings, help and
// the incident report shown after a battle.
import { MAPS, MAP_ORDER } from '../sim/maps.js';
import { TOWERS, ENEMIES, ECON } from '../sim/data.js';
import { parseMap } from '../sim/routing.js';
import { ROUTE_CSS, THEMES } from '../render/themes.js';
import { h, clear, fmtTime } from './dom.js';
import { icon } from './icons.js';
import { portraitKey } from './portraits.js';

const DEMO_LIST = [
  { id: 'demo-1', name: '分段取舍', sub: '分段内网 · 隔离西边界节点' },
  { id: 'demo-2', name: '旁路直通', sub: '骨干流域 · 节点失守与协议降级' },
  { id: 'demo-3', name: '蛰影现身', sub: '气隙深层 · 锁死链路与冗余切换' },
];

export function titleScreen(app) {
  const btn = (label, code, onclick, primary, delay) => h(`button.btn${primary ? '.primary' : ''}`, { onclick, style: { 'animation-delay': `${delay}s` } }, label, h('small', code));
  return h('div.screen.title-screen',
    h('div.kicker', 'DOMAIN//XIYU · GUARDIAN DAEMON'),
    h('h1', '网络安全攻防战'),
    h('h2', '汐 域 防 线'),
    h('div.lore', '“蛰影”正在向汐域渗透：蠕虫、木马、勒索程序与僵尸网络沿着链路扑向中枢。你是汐域的守护进程——部署安全设备，隔离交换节点，改写敌人的路。'),
    h('div.menu',
      btn('开始行动', 'DEPLOY', () => app.showSelect(), true, 0.05),
      btn('实战演示', 'LIVE DEMO', () => app.showDemos(), false, 0.1),
      btn('设备手册 · 威胁档案', 'CODEX', () => app.openCodex(), false, 0.15),
      btn('操作帮助', 'HELP', () => app.openHelp(), false, 0.2),
      btn('声音设置', 'AUDIO', () => app.openSettings(), false, 0.25)),
    h('div.boot', h('div', '[ OK ] 路由表已载入 · 3 域'), h('div', '[ OK ] 防护策略就绪'), h('div', { style: { color: 'var(--amber)' } }, '[WARN] 检测到异常接入流量')));
}

export function demoMenu(app) {
  return h('div.modal', { onclick: (e) => { if (e.target.classList.contains('modal')) app.closeModal(); } },
    h('div.dialog.panel',
      h('div.phead', h('h3', { html: `${icon('film')} 实战演示` }), h('button.btn.square', { onclick: () => app.closeModal(), html: icon('close') })),
      h('div.body',
        h('p.muted', { style: { 'font-size': '0.8rem' } }, '每段约 20 秒，从预设局面开始，按真实战场规则实时运行。随时可以退出。'),
        DEMO_LIST.map((d, i) => h('button.btn.upg', { onclick: () => app.startDemo(d.id) },
          h('header', h('span', { html: `${icon('play')} 演示 ${i + 1} · ${d.name}` })), h('p', d.sub))),
        h('button.btn.primary', { onclick: () => app.startDemo('demo-1', true), html: `${icon('film')} 连续播放全部三段` }))));
}

/** Schematic of a map for the level cards. */
export function drawMiniMap(canvas, map) {
  const grid = parseMap(map);
  const theme = THEMES[map.theme];
  const W = 640, H = 440;
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, hex(theme.skyMid));
  bg.addColorStop(1, hex(theme.skyTop));
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = `${hex(theme.grid)}33`;
  g.lineWidth = 1;
  for (let x = 0; x < W; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (let y = 0; y < H; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  const s = Math.min((W - 40) / grid.W, (H - 40) / grid.H);
  const ox = (W - s * grid.W) / 2, oy = (H - s * grid.H) / 2;
  const px = (i) => ox + (i % grid.W) * s, py = (i) => oy + ((i / grid.W) | 0) * s;
  grid.type.forEach((t, i) => {
    const x = px(i), y = py(i);
    if (t === 'void') return;
    if (t === 'gap') { g.fillStyle = map.theme === 'industrial' ? 'rgba(255,120,30,0.3)' : 'rgba(70,200,255,0.3)'; g.fillRect(x, y, s + 0.5, s + 0.5); return; }
    if (t === 'obstacle') { g.fillStyle = hex(theme.facility2); g.fillRect(x + s * 0.22, y + s * 0.22, s * 0.56, s * 0.56); return; }
    if (t === 'platform') {
      g.fillStyle = hex(theme.platform); g.fillRect(x + 2, y + 2, s - 4, s - 4);
      g.strokeStyle = '#4dffd0'; g.lineWidth = 2; g.strokeRect(x + 5, y + 5, s - 10, s - 10);
      return;
    }
    g.fillStyle = t === 'legacy' ? '#8a6236' : hex(theme.roadLight);
    g.fillRect(x + 0.5, y + 0.5, s - 1, s - 1);
    if (t === 'node') {
      g.fillStyle = '#0a1224'; g.beginPath(); g.arc(x + s / 2, y + s / 2, s * 0.4, 0, 7); g.fill();
      g.strokeStyle = '#4dffd0'; g.lineWidth = 3; g.stroke();
    }
  });
  const label = (i, text, color) => {
    const x = px(i) + s / 2, y = py(i) + s / 2;
    g.fillStyle = color;
    g.beginPath(); g.arc(x, y, s * 0.62, 0, 7); g.fill();
    g.fillStyle = '#06101f'; g.font = `800 ${Math.round(s * 0.72)}px Orbitron, Bahnschrift, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, x, y + 1);
  };
  for (const [k, i] of Object.entries(grid.entries)) label(i, k, ROUTE_CSS[k]);
  for (const [k, i] of Object.entries(grid.exits)) label(i, k, '#ff5c78');
}

function threatSummary(map) {
  const set = new Set();
  for (const wave of map.waves) for (const row of wave) set.add(row[0]);
  return [...set];
}

export function selectScreen(app) {
  const cards = MAP_ORDER.map((id, i) => {
    const map = MAPS[id];
    const canvas = h('canvas');
    drawMiniMap(canvas, map);
    const nodes = Object.keys(map.nodeNames).length;
    return h('button.panel.mapcard', { onclick: () => app.startPlay(id), style: { 'animation-delay': `${i * 0.08}s` }, 'data-map': id },
      canvas,
      h('div.body',
        h('h3', map.name, h('span', map.code)),
        h('div.sub', map.subtitle),
        h('p', map.brief),
        h('ul', map.tactics.map((t) => h('li', t))),
        h('div', { style: { display: 'flex', gap: '0.15rem', 'align-items': 'center' } }, threatSummary(map).map((t) => h('img', { src: app.portraits[portraitKey(t)], alt: ENEMIES[t].name, title: ENEMIES[t].name, style: { width: '2.1rem', height: '2.1rem' } }))),
        h('div.foot',
          h('div.facts', h('span.tag', `${map.waves.length} 波`), h('span.tag', `${Object.keys(map.entries).length} 入口`), h('span.tag', `${Object.keys(map.exits).length} 中枢`), h('span.tag', `${nodes} 节点`)),
          h('span.btn.primary', { html: `进入 ${icon('arrow')}` }))));
  });
  return h('div.screen.select-screen',
    h('div.shead',
      h('button.btn', { onclick: () => app.showTitle(), html: `${icon('back')} 返回` }),
      h('h2', '选择防区'), h('span.code', 'SELECT SECTOR // 三处防区均可直接进入'),
      h('button.btn', { onclick: () => app.openHelp(), html: `${icon('help')} 帮助` })),
    h('div.maps', cards));
}

export function pauseMenu(app, session) {
  return h('div.modal',
    h('div.dialog.panel',
      h('div.phead', h('h3', { html: `${icon('pause')} 行动暂停` }), h('span.code', session.game.map.code)),
      h('div.body',
        h('button.btn.primary.big', { onclick: () => app.closeModal(), html: `${icon('play')} 继续行动` }),
        h('button.btn', { onclick: () => app.startPlay(session.mapId), html: `${icon('restart')} 重新开始` }),
        h('button.btn', { onclick: () => app.showSelect(), html: `${icon('back')} 返回关卡选择` }),
        h('button.btn', { onclick: () => app.openCodex(), html: `${icon('book')} 设备手册 · 威胁档案` }),
        h('button.btn', { onclick: () => app.openHelp(), html: `${icon('help')} 操作帮助` }),
        volumeControls(app))));
}

export function volumeControls(app) {
  const a = app.audio;
  const slider = (label, key) => {
    const out = h('span.num', `${Math.round(a.volume[key] * 100)}`);
    const input = h('input', { type: 'range', min: '0', max: '100', value: String(Math.round(a.volume[key] * 100)), 'aria-label': label });
    input.addEventListener('input', () => { a.setVolume(key, input.value / 100); out.textContent = input.value; });
    return h('label.slider', h('span', label), input, out);
  };
  const mute = h('button.btn', { onclick: () => { app.toggleMute(); refresh(); } });
  const refresh = () => { mute.innerHTML = `${icon(a.muted ? 'soundOff' : 'soundOn')} ${a.muted ? '已静音（点击恢复）' : '一键静音'}`; };
  refresh();
  return h('div', { style: { display: 'flex', 'flex-direction': 'column', gap: '0.5rem', 'border-top': '1px solid var(--line)', 'padding-top': '0.7rem' } },
    slider('总音量', 'master'), slider('音乐', 'music'), slider('环境', 'ambience'), slider('音效', 'sfx'), mute);
}

export function settingsDialog(app) {
  return h('div.modal', { onclick: (e) => { if (e.target.classList.contains('modal')) app.closeModal(); } },
    h('div.dialog.panel',
      h('div.phead', h('h3', { html: `${icon('soundOn')} 声音设置` }), h('button.btn.square', { onclick: () => app.closeModal(), html: icon('close') })),
      h('div.body', volumeControls(app))));
}

export function helpDialog(app) {
  const table = (rows) => h('table', rows.map(([a, b]) => h('tr', h('td', { html: a }), h('td', { html: b }))));
  const k = (s) => `<span class="key">${s}</span>`;
  return h('div.modal', { onclick: (e) => { if (e.target.classList.contains('modal')) app.closeModal(); } },
    h('div.dialog.wide.panel',
      h('div.phead', h('h3', { html: `${icon('help')} 操作与规则` }), h('button.btn.square', { onclick: () => app.closeModal(), html: icon('close') })),
      h('div.body',
        h('div.help',
          h('div',
            h('h5', '视角'),
            table([['中键拖动', '旋转视角'], [`${k('Shift')} + 中键`, '平移'], ['滚轮', '缩放'], [k('Home'), '回到全图视角'], [k('T'), '俯视']]),
            h('h5', '部署与操作（左键）'),
            table([['拖动卡牌', '拖到战场上部署，放下前可见范围'], ['单击卡牌', '再单击地块部署'], [`${k('1')}–${k('6')}`, '选择防火墙 / 蜜罐 / 网闸 / 拦截器 / 沙箱 / 修复进程'], [`${k('Z')} ${k('X')} ${k('C')}`, '应急隔离器 / 协议降级 / 备份还原'], [`${k('R')}`, '旋转拦截器朝向'], [`${k('Enter')} / ${k('Esc')}`, '确认 / 取消'], ['右键', '取消当前操作'], ['单击单位或地块', '查看详情、升级、技能、拆除'], [`${k('U')} ${k('I')} ${k('E')} ${k('Del')}`, '升级分支一 / 二、技能、拆除']]),
            h('h5', '节奏'),
            table([[k('N'), '开始 / 提前呼叫下一波（提前有算力奖励）'], [k('空格'), '暂停；暂停时仍可部署'], [k('Tab'), '切换 1× / 2× / 3×'], [`${k('M')} ${k('B')} ${k('H')}`, '静音 / 手册 / 帮助']])),
          h('div',
            h('h5', '胜负与资源'),
            h('p', `敌人抵达中枢会扣减完整度（共 ${ECON.maxIntegrity} 点），归零即失守；撑过全部波次并清场即胜利。`),
            table([['<span style="color:var(--amber)">算力</span>', '随时间与击杀增长，用于部署、升级、备份还原'], ['<span style="color:var(--cyan)">情报</span>', `来自波次、优先目标击杀、节点对峙（每 ${ECON.holdIntelEvery} 秒 +1），用于隔离节点、分支升级与情报道具`], ['拆除', `返还 ${Math.round(ECON.refund * 100)}% 算力；被摧毁不返还`]]),
            h('h5', '隔离与改道'),
            h('p', { html: '在<b>交换节点</b>部署防火墙、网闸或插入应急隔离器会让这一格无法通行，全部入侵路线立即重新收敛，场上敌人从当前位置转向。节点上的设备被摧毁或拆除后，旁路直通、路线改回。' }),
            h('p', `虚线是确认前的预览路线。任何改动都不能让某个入口或场上敌人无路可走。节点复通后 ${ECON.nodeCooldown} 秒内不能再次隔离。`),
            h('h5', '状态'),
            table([['<span style="color:#ff5ea8">加密</span>', '暂停攻击、治疗与技能；阻挡和隔离仍有效。解除：到时自动失效，或用「冗余切换」「备份还原」'], ['<span style="color:#7fd8ff">护盾</span>', '优先吸收伤害，打光即碎；深度脱壳沙箱对敌方护壳三倍伤害，蜃楼的风暴会削弱己方护盾'], ['伪装 / 潜伏', '显形前拦截器无法主动瞄准。解除：沙箱范围、旧链路、协议降级、阻挡'], ['限速 / 诱捕', '减速 / 无法移动和攻击，到时恢复'], ['追踪标记', '被蜜标反制标记的进程受到伤害 +50%']]),
            h('h5', '阻挡'),
            h('p', '阻挡只是拦住敌人交战，不改变道路是否通行；超过阻挡容量的敌人照常通过。链路上的防火墙和蜜罐不会截断道路。'))))));
}

function bar(value, max, color) {
  return h('div.bar', h('i', { style: { width: `${max ? (100 * value) / max : 0}%`, background: color } }));
}

function drawTimeline(canvas, game) {
  const W = 900, H = 128;
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const total = Math.max(1, game.time);
  const x = (t) => 10 + (t / total) * (W - 20);
  g.strokeStyle = 'rgba(100,178,255,0.35)';
  g.beginPath(); g.moveTo(10, 70); g.lineTo(W - 10, 70); g.stroke();
  g.font = '600 13px Consolas, monospace';
  g.textAlign = 'center';
  for (const ev of game.stats.timeline) {
    if (ev.kind === 'wave') {
      g.fillStyle = 'rgba(56,216,255,0.5)';
      g.fillRect(x(ev.t), 62, 2, 16);
      g.fillStyle = '#7f9cc6';
      g.fillText(ev.wave, x(ev.t), 94);
    } else if (ev.kind === 'leak') {
      g.fillStyle = '#ff4d6a';
      g.beginPath(); g.arc(x(ev.t), 48 - ((ev.t * 7) % 3) * 6, 4, 0, 7); g.fill();
    } else if (ev.kind === 'towerLost') {
      g.fillStyle = '#ffc247';
      g.fillRect(x(ev.t) - 3, 22, 7, 7);
    } else if (ev.kind === 'phase') {
      g.fillStyle = '#b58cff';
      g.beginPath(); g.moveTo(x(ev.t), 4); g.lineTo(x(ev.t) + 6, 14); g.lineTo(x(ev.t) - 6, 14); g.fill();
    }
  }
  g.textAlign = 'left';
  g.fillStyle = '#ff4d6a'; g.fillText('● 突破', 12, 121);
  g.fillStyle = '#ffc247'; g.fillText('■ 设备损毁', 82, 121);
  g.fillStyle = '#b58cff'; g.fillText('▲ 首领阶段', 180, 121);
}

function assessment(game, won) {
  const s = game.stats;
  const out = [];
  if (won) out.push(game.integrity >= 17 ? '中枢几乎未受影响，处置干净利落。' : game.integrity >= 9 ? '中枢受到有限损害，整体处置有效。' : '中枢严重受损，但最终守住了汐域。');
  else out.push(`中枢在第 ${game.waveIndex} 波失守。`);
  const leaks = Object.entries(s.leakByType).sort((a, b) => b[1] - a[1]);
  if (leaks.length) out.push(`突破最多的是${ENEMIES[leaks[0][0]].name}（${leaks[0][1]} 次）。`);
  if (leaks[0]?.[0] === 'hotspot') out.push('建议在空中通道方向部署拦截器。');
  if (leaks[0]?.[0] === 'trojan') out.push('建议在汇流处部署沙箱，或用协议降级让木马现形。');
  if (!s.isolations) out.push('本次未隔离任何节点——改道可以拉长敌人路程、让两路汇到同一片火力下。');
  if (s.towersLost >= 4) out.push('设备损失偏多，考虑补充修复进程并善用冗余切换。');
  return out.join('');
}

export function resultScreen(app, session) {
  const g = session.game;
  const won = g.over === 'victory';
  const s = g.stats;
  const kills = Object.entries(s.kills).sort((a, b) => b[1] - a[1]);
  const maxKill = kills.length ? kills[0][1] : 1;
  const leaks = Object.entries(s.leakByType).sort((a, b) => b[1] - a[1]);
  const dmg = Object.entries(s.damageByTower).sort((a, b) => b[1] - a[1]);
  const maxDmg = dmg.length ? dmg[0][1] : 1;
  const enemyRow = ([type, n], max, color) => h('div.tally', h('img', { src: app.portraits[portraitKey(type)], alt: '' }), h('span', ENEMIES[type].name), bar(n, max, color), h('b', n));
  const kpi = (label, value) => h('div.kpi', h('label', label), h('b', value));
  const timeline = h('canvas.timeline');
  drawTimeline(timeline, g);
  const waves = won ? g.totalWaves : Math.max(0, g.waveIndex - 1);
  return h('div.screen.result-screen',
    h('div.report.panel',
      h('div.phead', h('h3', { html: `${icon('log')} 事件报告` }), h('span.code', `INCIDENT REPORT // ${g.map.code}`)),
      h('div.body',
        h('div.verdict',
          h('div', h(`h2.${won ? 'win' : 'lose'}`, won ? '威胁处置成功' : '中枢失守'), h('p', `防区「${g.map.name}」 · 历时 ${fmtTime(g.time)}`)),
          h('p', { style: { 'text-align': 'right' } }, h('div', `结论码 ${won ? 'RESOLVED' : 'BREACHED'}`), h('div', `中枢完整度 ${g.integrity}/${g.maxIntegrity}`))),
        h('div.kpis', kpi('守住波次', `${waves}/${g.totalWaves}`), kpi('清除进程', s.totalKills), kpi('突破次数', s.leaks), kpi('隔离节点', s.isolations), kpi('路由收敛', s.reroutes), kpi('设备损毁', s.towersLost)),
        h('div.cols3',
          h('div', h('h5', '清除构成'), kills.length ? kills.map((k) => enemyRow(k, maxKill, 'var(--teal)')) : h('p.muted', '无')),
          h('div', h('h5', '突破构成'), leaks.length ? leaks.map((k) => enemyRow(k, leaks[0][1], 'var(--red)')) : h('p.muted', '无任何敌人突破'),
            h('h5', { style: { 'margin-top': '0.8rem' } }, '资源与操作'),
            h('div.tally', h('span', '消耗算力'), h('b', Math.round(s.computeSpent))), h('div.tally', h('span', '消耗情报'), h('b', s.intelSpent)),
            h('div.tally', h('span', '部署 / 拆除'), h('b', `${s.towersBuilt}/${s.towersRemoved}`)), h('div.tally', h('span', '道具 / 技能'), h('b', `${s.items}/${s.skills}`))),
          h('div', h('h5', '设备输出'), dmg.length ? dmg.map(([type, v]) => h('div.tally', h('img', { src: app.portraits[portraitKey(type)], alt: '' }), h('span', TOWERS[type].name), bar(v, maxDmg, 'var(--cyan)'), h('b', Math.round(v)))) : h('p.muted', '无'))),
        h('div.cols3', { style: { 'grid-template-columns': '1fr' } }, h('div', h('h5', '事件时间线（下方数字为波次）'), timeline)),
        h('div.assess', assessment(g, won)),
        h('div.row',
          h('button.btn', { onclick: () => app.showSelect(), html: `${icon('back')} 返回关卡选择` }),
          h('button.btn.primary', { onclick: () => app.startPlay(session.mapId), html: `${icon('restart')} 重新开始` })))));
}
