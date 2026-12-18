// 应用入口：屏幕流转、游戏循环、动作分发、演示与导出模式。
import { createGame, stepGame, deployTower, upgradeTower, sellTower, castSkill, useItem, STEP, logMsg, damageEnemy, debugSpawn, recomputeRoutes, startWave } from './game.js';
import { GameScene } from './scene.js';
import { UI } from './ui.js';
import { InputController } from './input.js';
import { AudioEngine } from './audio.js';
import { MAPS, WAVES } from './maps.js';
import { DEMO_DEFS, DemoController } from './demos.js';
import { installVideoExport } from './videoExport.js';
import { ENEMIES, BOSSES, TOWERS } from './defs.js';

const canvas = document.getElementById('gl');
const audio = new AudioEngine();
const scene = new GameScene(canvas);
const ui = new UI(audio);

let game = null;
let mode = 'menu'; // menu | game | demo | export
let demoCtl = null;
let exportMode = false;
let exportFps = 60;
let exportFrames = 0;
let seenEnemyTypes = new Set();
let lastT = performance.now();
let acc = 0;
let lastSimTime = 0;
function simDt() { const d = Math.max(0, game.time - lastSimTime); lastSimTime = game.time; return d; }

// ---------- 首次手势解锁音频 ----------
const ensureAudio = () => audio.ensure();
window.addEventListener('pointerdown', ensureAudio);
window.addEventListener('keydown', ensureAudio);

// ---------- 场景事件 → 音效与界面反应 ----------
scene.onEvent = (ev) => {
  audio.handleEvent(ev);
  if (!game) return;
  switch (ev.type) {
    case 'waveStart':
      ui.banner(`第 ${ev.index + 1} 波${ev.flood ? ' · 洪峰来袭' : ''}${ev.boss ? ' · BOSS' : ''}`, ev.flood || ev.boss ? 'flood' : '', 2.0);
      break;
    case 'spawn': {
      const def = ENEMIES[ev.etype] || BOSSES[ev.etype];
      if (def && !seenEnemyTypes.has(ev.etype) && !ev.boss) {
        seenEnemyTypes.add(ev.etype);
        ui.toast(`新威胁登场：${def.name}`, 'warn', 2.6);
      }
      break;
    }
    case 'bossSpawn': {
      const def = BOSSES[ev.etype];
      ui.toast(`⚠ BOSS 登场：${def.name}（${def.title}）`, 'err', 3.5);
      ui.banner('BOSS 来袭', 'flood', 2.2);
      scene.addShake(0.55, 0.9);
      break;
    }
    case 'leak': {
      const vg = document.getElementById('vignette');
      if (vg) { vg.classList.remove('flash'); void vg.offsetWidth; vg.classList.add('flash'); }
      scene.addShake(0.12, 0.2);
      break;
    }
    case 'floodWarn':
      ui.banner('洪峰预警', 'flood', 2.4);
      ui.toast('洪峰预警：三入口即将同时大量出兵！', 'err', 3);
      audio.play('warn');
      break;
    case 'floodpeak': scene.addShake(0.4, 0.5); break;
    case 'bossDeath': scene.addShake(0.5, 0.7); break;
    case 'towerDestroyed': scene.addShake(0.16, 0.25); break;
    case 'payload': scene.addShake(0.22, 0.3); break;
    case 'gameOver':
      setTimeout(() => {
        if ((mode === 'game') && game && game.over) {
          mode = 'menu';
          ui.showResult(game);
          audio.setMap('menu');
        }
      }, 1400);
      break;
    default: break;
  }
};

// ---------- 动作 ----------
const actions = {
  screen(name) {
    if (name === 'settings' && (mode === 'game' || mode === 'demo' || mode === 'menu-paused')) {
      this._settingsReturn = mode;
      if (game) game.paused = true;
      ui.showScreen('settings');
      return;
    }
    ui.showScreen(name);
    if (name === 'title' || name === 'levels' || name === 'demos' || name === 'codex' || name === 'help') {
      if (mode !== 'export') mode = 'menu';
      audio.setMap('menu');
    }
  },
  back(target) {
    if (this._settingsReturn) {
      const ret = this._settingsReturn;
      this._settingsReturn = null;
      if (ret === 'game' && game) { game.paused = true; ui.showScreen('pause'); mode = 'menu-paused'; return; }
      if (ret === 'demo') { ui.showScreen('demo'); mode = 'demo'; return; }
      if (ret === 'menu-paused') { ui.showScreen('pause'); mode = 'menu-paused'; return; }
    }
    ui.showScreen(target);
    mode = 'menu';
    audio.setMap('menu');
  },
  startMap(mapId) {
    game = createGame(mapId, { seed: (Math.random() * 1e9) | 0 });
    seenEnemyTypes = new Set();
    scene.buildMap(game);
    ui.bindGame(game);
    ui.showScreen('game');
    ui.setDemoChrome(null, false);
    mode = 'game';
    acc = 0;
    lastSimTime = 0;
    audio.setMap(mapId);
    input.cancel();
    ui.banner(game.def.name, '', 2.0);
    scheduleTutorial();
  },
  startDemo(demoId) {
    const def = DEMO_DEFS[demoId];
    if (!def) return;
    game = createGame(def.mapId, { seed: def.seed, prepTime: 99999, compute: def.compute ?? 400, intel: def.intel ?? 80 });
    seenEnemyTypes = new Set(Object.keys(ENEMIES)); // 演示中不弹“新威胁”提示
    scene.buildMap(game);
    def.setup(game, demoCtx);
    ui.bindGame(game);
    ui.showScreen('demo');
    ui.setDemoChrome(def.title, true);
    mode = 'demo';
    lastSimTime = 0;
    demoCtl = new DemoController(def, demoCtx);
    audio.setMap(def.mapId);
    input.cancel();
  },
  pause() {
    if (mode !== 'game' || !game || game.over) return;
    game.paused = true;
    ui.setSpeedButtons(game.speed, true);
    ui.showScreen('pause');
    mode = 'menu-paused';
  },
  resume() {
    if (!game) return;
    game.paused = false;
    ui.setSpeedButtons(game.speed, false);
    ui.showScreen('game');
    mode = 'game';
    lastT = performance.now();
  },
  speed(n) {
    if (!game || mode !== 'game') return;
    game.speed = n;
    game.paused = false;
    ui.setSpeedButtons(n, false);
    if (ui.screen === 'pause') { ui.showScreen('game'); mode = 'game'; }
  },
  restart() {
    if (mode === 'demo' && demoCtl) { actions.startDemo(demoCtl.def.id); return; }
    if (game) actions.startMap(game.mapId);
  },
  quit() {
    mode = 'menu';
    demoCtl = null;
    ui.setDemoChrome(null, false);
    ui.showScreen('levels');
    audio.setMap('menu');
    input.cancel();
  },
  quitDemo() {
    mode = 'menu';
    demoCtl = null;
    ui.setDemoChrome(null, false);
    ui.subtitle('');
    ui.showScreen('demos');
    audio.setMap('menu');
    input.cancel();
  },
  defaultView() { scene.setDefaultView(); },
  callWave() {
    if (!game || game.over) return;
    if (game.phase !== 'prep' && game.phase !== 'break') return;
    const next = game.waveIndex + 1;
    if (next >= WAVES[game.mapId].length) return;
    startWave(game, next);
    ui.toast(`第 ${next + 1} 波提前来袭！`, 'warn', 2);
  },
  escape() {
    if (mode === 'demo') { actions.quitDemo(); return; }
    if (mode === 'export') return;
    if (ui.screen === 'pause') { actions.resume(); return; }
    if (mode === 'game') { actions.pause(); return; }
    if (ui.screen !== 'title' && ui.screen !== 'game') { ui.showScreen('title'); mode = 'menu'; }
  },
  towerAction(act, towerId, branch) {
    if (!game) return;
    let r;
    if (act === 'upgrade') r = upgradeTower(game, towerId, branch);
    else if (act === 'sell') r = sellTower(game, towerId);
    else if (act === 'skill') r = castSkill(game, towerId);
    if (r && !r.ok) { ui.toast(r.reason, 'err'); audio.play('deny'); }
    else if (r && r.ok) {
      if (act === 'sell') { ui.select(null); scene.hideRange(); }
      ui._refreshSelPanel(game);
      if (input) input.showSelRange();
    }
  },
  tryDeploy(type, cell, facing) {
    if (!game) return null;
    const r = deployTower(game, type, cell.x, cell.y, facing);
    if (!r.ok) { ui.toast(r.reason, 'err'); audio.play('deny'); return null; }
    ui.select({ kind: 'tower', id: r.tower.id });
    scene.setSelection(game, cell);
    return r.tower;
  },
  tryItem(itemId, cell, towerId) {
    if (!game) return;
    const r = useItem(game, itemId, cell.x, cell.y, towerId);
    if (!r.ok) { ui.toast(r.reason, 'err'); audio.play('deny'); }
  },
  previewIsolation(cell) {
    if (!game) return null;
    const key = cell.x + ',' + cell.y;
    const saved = new Set(game.blocked);
    game.blocked.add(key);
    const routes = game.grid.computeRoutes(game.blocked, game.costMods);
    game.blocked = saved;
    const changed = [];
    const disconnected = [];
    for (const [k, r] of Object.entries(routes)) {
      const cur = game.routes[k];
      if (!r) { disconnected.push(k); changed.push(k); continue; }
      if (!cur) { changed.push(k); continue; }
      if (r.path.length !== cur.path.length || r.path.some((p, i) => p.x !== cur.path[i].x || p.y !== cur.path[i].y)) changed.push(k);
    }
    return { routes, changed, disconnected };
  },
  select(sel) { ui.select(sel); },
  // 演示专用：直接触发关键事件（走游戏同一逻辑路径）
  demoSmashTower(towerId) {
    if (!game) return;
    const t = game.towers.find(x => x.id === towerId);
    if (t) {
      game.events.push({ type: 'towerHit', x: t.x, y: t.y, dmg: 999 });
      destroyTowerDirect(t);
    }
  },
  demoDamageBoss(frac) {
    if (!game) return;
    const boss = game.enemies.find(e => e.boss);
    if (boss) damageEnemy(game, boss, boss.maxHp * frac, {});
  },
  demoSetBossHp(frac) {
    if (!game) return;
    const boss = game.enemies.find(e => e.boss);
    if (boss) {
      boss.hp = boss.maxHp * frac;
      boss.hitFlash = 0.3;
      game.events.push({ type: 'enemyHit', enemyId: boss.id, dmg: 0, x: boss.x, z: boss.z });
    }
  },
  demoSpawn(type, entrance, progress) {
    if (!game) return;
    debugSpawn(game, type, entrance, { progress });
  },
};

// 直接摧毁塔（演示触发用，走与敌人伤害相同的移除逻辑）
function destroyTowerDirect(t) {
  // 复用 game 内部逻辑：将塔生命置负并触发摧毁分支
  const g = game;
  const idx = g.towers.indexOf(t);
  if (idx < 0) return;
  g.stats.lost++;
  logMsg(g, `「${TOWERS[t.type].name}」(${t.x},${t.y}) 被摧毁！`, 'bad');
  g.events.push({ type: 'towerDestroyed', x: t.x, y: t.y, ttype: t.type });
  g.towers.splice(idx, 1);
  g.towerAtCell.delete(t.x + ',' + t.y);
  for (const e of g.enemies) if (e.blockedBy === t.id) { e.blockedBy = 0; e.state = 'march'; }
  if (g.grid.at(t.x, t.y) === 'N') {
    const node = g.grid.nodeByKey.get(t.x + ',' + t.y);
    const st = g.nodeState.get(node.key);
    if (st.isolated && st.towerId === t.id) {
      st.isolated = false; st.towerId = 0; st.isolator = null;
      st.cooldownUntil = g.time + 6;
      g.blocked.delete(node.key);
      g.events.push({ type: 'unisolate', x: node.x, y: node.y });
      logMsg(g, `节点「${node.name}」被摧毁，设备旁路直通，道路重新打开。`, 'warn');
      recomputeRoutes(g);
    }
  }
}

// ---------- 新手引导 ----------
function scheduleTutorial() {
  let done = false;
  try { done = !!localStorage.getItem('xd-tutorial-done'); } catch (e) { /* ignore */ }
  if (done) return;
  const hints = [
    [1500, '从底部部署栏把卡片拖到地图上，即可部署防御塔', 'good'],
    [9000, '在交换节点上部署「网闸」可隔离节点、改变敌人路线', 'warn'],
    [17000, '拖动到节点时可预览改道后的路线；会封死入口的操作会被拒绝', 'warn'],
    [26000, '选中塔可升级、释放技能或撤下；空格暂停，1/2/3 倍速', 'good'],
  ];
  for (const [ms, text, kind] of hints) {
    setTimeout(() => {
      if (mode === 'game' && game && !game.over) ui.toast(text, kind, 3.4);
    }, ms);
  }
  setTimeout(() => { try { localStorage.setItem('xd-tutorial-done', '1'); } catch (e) { /* ignore */ } }, 30000);
}

// ---------- 演示上下文 ----------
const demoCtx = {
  getGame: () => game,
  ui, scene, audio, actions, input: null,
  setMode: (m) => { mode = m; },
};

const input = new InputController({ canvas, scene, ui, audio, getGame: () => game, actions });
demoCtx.input = input;
ui.onAction = (action, ...args) => {
  const fn = actions[action];
  if (fn) fn.apply(actions, args);
};

// ---------- 导出接口 ----------
installVideoExport({
  getState: () => ({ mode, game, demoCtl }),
  startExport(runId, fps) {
    const def = DEMO_DEFS[runId];
    if (!def) throw new Error('unknown run ' + runId);
    exportMode = true;
    exportFps = fps;
    game = createGame(def.mapId, { seed: def.seed, prepTime: 99999, compute: def.compute ?? 400, intel: def.intel ?? 80 });
    seenEnemyTypes = new Set(Object.keys(ENEMIES));
    scene.buildMap(game);
    def.setup(game, demoCtx);
    ui.bindGame(game);
    ui.showScreen('demo');
    ui.setDemoChrome(def.title, false);
    mode = 'export';
    lastSimTime = 0;
    demoCtl = new DemoController(def, demoCtx);
    audio.stopMusic();
    input.cancel();
    exportFrames = Math.ceil(def.duration * fps);
    return exportFrames;
  },
  exportFrame(i) {
    if (!demoCtl) return;
    const target = i / exportFps;
    demoCtl.advanceTo(target);
    scene.sync(game, game.time, simDt());
    ui.update(game, 0);
    scene.render();
  },
  endExport() {
    exportMode = false;
    mode = 'menu';
    demoCtl = null;
    ui.setDemoChrome(null, false);
    ui.subtitle('');
    ui.showScreen('title');
  },
});

// ---------- 主循环 ----------
function frame(now) {
  requestAnimationFrame(frame);
  const realDt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  if (exportMode) return; // 导出模式由 videoExport.frame 驱动，实时循环不推进对局
  if ((mode === 'game' || mode === 'menu-paused') && game) {
    if (mode === 'game' && !game.paused && !game.over) {
      acc += realDt * game.speed;
      let steps = 0;
      while (acc >= STEP && steps < 15) { stepGame(game, STEP); acc -= STEP; steps++; }
      if (steps >= 15) acc = 0;
    }
    scene.sync(game, game.time, simDt());
    ui.update(game, realDt);
    scene.render();
  } else if (mode === 'demo' && demoCtl && game) {
    if (!window.__xdPauseDemo) demoCtl.advance(realDt);
    scene.sync(game, game.time, simDt());
    ui.update(game, realDt);
    scene.render();
    if (demoCtl.time >= demoCtl.def.duration + 2.5) actions.quitDemo();
  } else if (game && scene.mapGroup) {
    // 菜单背景：缓慢环绕
    scene.cam.theta += realDt * 0.04;
    scene.sync(game, game.time, realDt);
    lastSimTime = game.time;
    scene.render();
  }
}

// ---------- 启动 ----------
function applyUiScale() {
  const z = Math.max(0.75, Math.min(2.5, Math.min(window.innerWidth / 1600, window.innerHeight / 900)));
  document.getElementById('ui').style.zoom = z;
}
window.addEventListener('resize', () => { scene.resize(); applyUiScale(); });
applyUiScale();
// 标题背景：展示用对局
game = createGame('map2', { seed: 7, prepTime: 99999 });
scene.buildMap(game);
ui.showScreen('title');
audio.setMap('menu');
requestAnimationFrame(frame);

// 调试钩子
window.__xd = {
  get game() { return game; }, get mode() { return mode; }, get demoCtl() { return demoCtl; },
  actions, scene, ui, audio, input,
  step(n = 1) { for (let i = 0; i < n; i++) stepGame(game, STEP); scene.sync(game, game.time, simDt()); ui.update(game, 0); scene.render(); },
  setRes(c, i) { game.compute = c; game.intel = i; },
  syncNow() { scene.sync(game, game.time, simDt()); ui.update(game, 0); scene.render(); },
};
