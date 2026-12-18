// Main application bootstrap, input handling, Blender camera controls, demo player & window.videoExport API
import { TOWER_DEFS, ITEM_DEFS } from './constants.js';
import { keyOf } from './pathfinding.js';
import { GameEngine, tileToWorld } from './engine.js';
import { SceneRenderer } from './renderer3d.js';
import { AudioEngine } from './audio.js';
import { createUI } from './ui.js';
import { DEMO_IDS, DEMO_META, DemoDirector } from './demos.js';

const engine = new GameEngine();
const audio = new AudioEngine();
const renderer = new SceneRenderer(document.getElementById('viewport'), document.getElementById('app'));
const demoDirector = new DemoDirector();

const appState = {
  screen: 'menu', // 'menu' | 'playing' | 'demo'
  dragState: null, // { kind, isItem, aimYaw, preview, placingInterceptorTile }
  hoverTile: null,
  pointerPos: null,
  selected: null,  // { type: 'tower'|'enemy'|'node'|'tile', id/key/gx/gy }
  aimingInterceptor: null, // { gx, gy, yaw }
  exportMode: false,
  exportSimTime: 0,
  exportDemoId: null,
  exportFps: 30,
};

let lastFrameTs = performance.now();
let menuOrbitTime = 0;
let reportShown = false;

// Audio unlock on first gesture (Requirement 4.3)
const unlockOnce = () => { audio.unlock(); };
window.addEventListener('pointerdown', unlockOnce, { once: true });
window.addEventListener('keydown', unlockOnce, { once: true });

const ui = createUI({
  onMenuSelectMap(mapId) {
    audio.play('click');
    engine.reset(mapId, 20261218);
    audio.setTheme(engine.map.theme);
    renderer.loadMap(engine.map);
  },
  onStartGame(mapId) {
    ui.clearToasts();
    audio.unlock();
    audio.play('waveStart');
    appState.screen = 'playing';
    appState.selected = null;
    appState.dragState = null;
    appState.aimingInterceptor = null;
    reportShown = false;
    engine.reset(mapId, 20261218);
    audio.setTheme(engine.map.theme);
    renderer.loadMap(engine.map);
    ui.setForecastVisible(true);
    ui.showToast(`已接入【${engine.map.name}】— 拖放设备开始布防`, 'route');
  },
  onStartDemo(demoId) {
    audio.unlock();
    startInteractiveDemo(demoId);
  },
  onExitDemo() {
    exitDemoToMenu();
  },
  onRestartMap() {
    ui.clearToasts();
    audio.play('click');
    appState.selected = null;
    appState.dragState = null;
    appState.aimingInterceptor = null;
    reportShown = false;
    engine.reset(engine.mapId, 20261218);
    renderer.loadMap(engine.map);
  },
  onReturnMenu() {
    ui.clearToasts();
    audio.play('click');
    appState.screen = 'menu';
    appState.selected = null;
    appState.dragState = null;
    appState.aimingInterceptor = null;
    demoDirector.activeId = null;
    engine.reset(engine.mapId, 20261218);
    renderer.loadMap(engine.map);
  },
  onStartWave() {
    audio.play('click');
    engine.startNextWave();
  },
  onSetSpeed(spd) {
    audio.play('click');
    engine.speed = spd;
  },
  onTogglePause() {
    audio.play('click');
    engine.paused = !engine.paused;
  },
  onSetPaused(val) {
    engine.paused = !!val;
  },
  isPaused() {
    return engine.paused;
  },
  onResetCamera() {
    audio.play('click');
    renderer.resetCamera(false);
  },
  onToggleMute() {
    const m = audio.toggleMute();
    return m;
  },
  onSetVolume(ch, v) {
    audio.setVolume(ch, v);
  },
  getAudioState() {
    return {
      masterVol: audio.masterVol,
      musicVol: audio.musicVol,
      sfxVol: audio.sfxVol,
      muted: audio.muted,
    };
  },
  onCardPointerDown(kind, isItem, ev) {
    if (appState.screen !== 'playing') return;
    appState.pointerPos = { x: ev.clientX, y: ev.clientY };
    audio.play('click');
    appState.selected = null;
    appState.aimingInterceptor = null;
    appState.dragState = {
      kind,
      isItem,
      aimYaw: 0,
      preview: null,
      pointerDownAt: performance.now(),
      movedFar: false,
      startX: ev.clientX,
      startY: ev.clientY,
    };
  },
  onCastSkill(towerId) {
    engine.activateTowerSkill(towerId);
  },
  onUpgradeTower(towerId, branchId) {
    engine.upgradeTower(towerId, branchId);
  },
  onSellTower(towerId) {
    if (engine.sellTower(towerId)) {
      appState.selected = null;
    }
  },
});

// Handle Engine Events -> SFX + Toasts + Floating text + Renderer VFX
function dispatchEvents() {
  const events = engine.drainEvents();
  renderer.processEvents(events);
  for (const ev of events) {
    switch (ev.type) {
      case 'towerPlaced': audio.play('place'); break;
      case 'towerUpgraded': audio.play('upgrade'); break;
      case 'towerSold': audio.play('sell'); break;
      case 'actionDenied':
        audio.play('denied');
        ui.showToast(ev.reason || '无法执行此操作', 'warn', appState.exportMode);
        break;
      case 'nodeIsolated':
        audio.play('nodeIsolate');
        ui.showToast(`节点【${ev.name}】已隔离`, 'route', appState.exportMode);
        break;
      case 'nodeReopened':
        audio.play('nodeReopen');
        ui.showToast(`节点【${ev.name}】已恢复旁路直通`, 'warn', appState.exportMode);
        break;
      case 'reroute':
        audio.play('reroute');
        break;
      case 'towerFire':
        audio.play(ev.kind === 'suppress' ? 'suppress' : 'rail');
        break;
      case 'pierceShot': audio.play('pierce'); break;
      case 'meleeArc': audio.play('melee'); break;
      case 'sandboxPulse': audio.play('sandbox'); break;
      case 'skillCast':
        audio.play(ev.skill === 'snare' ? 'snare' : 'failover');
        ui.showToast(ev.skill === 'snare' ? '【诱捕】已锁定附近威胁' : '【冗余切换】护盾展开并解除加密', 'skill', appState.exportMode);
        break;
      case 'wormClone': audio.play('wormClone'); break;
      case 'flooderRam': audio.play('flooderRam'); break;
      case 'enemyRevealed': audio.play('trojanReveal'); break;
      case 'trojanPayload':
        audio.play('trojanPayload');
        ui.showToast('警告：未显形木马载荷引爆！', 'warn', appState.exportMode);
        break;
      case 'towerEncrypted': audio.play('encrypt'); break;
      case 'telegraph':
        audio.play('telegraph');
        ui.showToast(ev.kind === 'hongfeng' ? '预警：万傀蓄力【洪峰】！' : (ev.kind === 'blackhole' ? '预警：蜃楼【伪路由】黑洞！' : '预警：蛰影锁死运维环！'), 'warn', appState.exportMode);
        break;
      case 'bossShockImpact': audio.play('bossShock'); break;
      case 'bossSpawn':
        audio.play('bossPhase');
        break;
      case 'bossPhase':
        audio.play('bossPhase');
        ui.showToast(`首领【${ev.boss.name}】进入：${ev.label}`, 'warn', appState.exportMode);
        break;
      case 'waveStart':
        audio.play('waveStart');
        ui.showToast(`第 ${ev.waveNum} 波：${ev.title}`, ev.surge || ev.boss ? 'warn' : 'info', appState.exportMode);
        break;
      case 'waveClear':
        audio.play('waveClear');
        ui.showToast(`第 ${ev.waveNum} 波击退！+${ev.intelGain} 情报`, 'skill', appState.exportMode);
        break;
      case 'newEnemy': {
        const tips = {
          flooder: '占 2 阻挡 · 优先冲击被隔离节点',
          trojan: '沙箱 / 旧链路 / 阻挡使其显形',
          rogueap: '拦截器可对空击落',
          ransomware: '蜜罐优先吸引 · 冗余切换解除加密',
          packer: '集中突破护盾或先清支援体',
        };
        ui.showToast(`新威胁：${ev.name}（${ev.tag}）${tips[ev.enemyType] ? ` — ${tips[ev.enemyType]}` : ''}`, 'warn', appState.exportMode);
        break;
      }
      case 'intelGain': {
        if (!appState.exportMode) {
          const sp = renderer.worldToScreen(ev.x, 1.5, ev.z);
          ui.spawnFloatText(sp.x, sp.y, `+${ev.amount} 情报`, '#fbbf24');
        }
        break;
      }
      case 'coreHit':
        audio.play('coreHit');
        ui.showToast(`中枢完整度 -${ev.dmg}！`, 'warn', appState.exportMode);
        break;
      case 'towerHit':
        if (!appState.exportMode && ev.dmg >= 20 && engine.simTime - (ev.tower._lastPop || 0) > 0.35) {
          ev.tower._lastPop = engine.simTime;
          const sp = renderer.worldToScreen(ev.tower.x, 1.85, ev.tower.z);
          ui.spawnFloatText(sp.x, sp.y, `-${Math.round(ev.dmg)}${ev.shieldHit ? ' 盾' : ''}`, ev.shieldHit ? '#7dd3fc' : '#fda4af');
        }
        break;
      case 'itemUsed':
        audio.play(ev.itemId === 'downgrade' ? 'itemDowngrade' : (ev.itemId === 'restore' ? 'itemRestore' : 'nodeIsolate'));
        if (!appState.exportMode && ev.itemId === 'restore' && ev.tower) {
          const sp = renderer.worldToScreen(ev.tower.x, 1.9, ev.tower.z);
          ui.spawnFloatText(sp.x, sp.y, `+${ev.heal} 还原`, '#6ee7b7');
        }
        break;
      case 'gameOver':
        audio.play(ev.victory ? 'victory' : 'defeat');
        if (!reportShown && appState.screen === 'playing') {
          reportShown = true;
          ui.openEventReport(engine, ev.victory);
        }
        break;
      default: break;
    }
  }
}

// ---------- BLENDER CAMERA & POINTER INPUT ----------
const canvas = document.getElementById('viewport');
let camDragMode = null; // 'orbit' | 'pan' | null
let lastMouseX = 0;
let lastMouseY = 0;

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
// Prevent Chrome middle-click auto-scroll cursor so Blender middle-drag orbit/pan feels native!
window.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); }, { passive: false });
window.addEventListener('pointerdown', (e) => {
  if (appState.screen !== 'playing' || appState.exportMode) return;
  if (e.button === 1) {
    e.preventDefault();
    camDragMode = e.shiftKey ? 'pan' : 'orbit';
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    return;
  }
  if (e.button === 2) {
    // Cancel active drag / aiming / selection
    appState.dragState = null;
    appState.aimingInterceptor = null;
    return;
  }
});

window.addEventListener('pointermove', (e) => {
  if (camDragMode && appState.screen === 'playing') {
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    if (camDragMode === 'orbit') renderer.orbit(dx, dy);
    else renderer.pan(dx, dy);
    return;
  }
  if (appState.screen !== 'playing') return;
  appState.pointerPos = { x: e.clientX, y: e.clientY };

  if (appState.aimingInterceptor) {
    const hit = renderer.pickTileFromClient(e.clientX, e.clientY, true);
    const base = tileToWorld(engine.map, appState.aimingInterceptor.gx, appState.aimingInterceptor.gy);
    if (hit) {
      appState.aimingInterceptor.yaw = Math.atan2(hit.wx - base.x, hit.wz - base.z);
      if (appState.dragState) appState.dragState.aimYaw = appState.aimingInterceptor.yaw;
    }
    return;
  }

  const preferPlat = appState.dragState && !appState.dragState.isItem && TOWER_DEFS[appState.dragState.kind]?.placement === 'platform';
  const picked = renderer.pickTileFromClient(e.clientX, e.clientY, preferPlat);
  appState.hoverTile = picked;

  if (appState.dragState) {
    if (Math.hypot(e.clientX - appState.dragState.startX, e.clientY - appState.dragState.startY) > 10) {
      appState.dragState.movedFar = true;
    }
    appState.dragState.preview = picked
      ? engine.previewPlacement(appState.dragState.kind, picked.gx, picked.gy, appState.dragState.isItem)
      : null;
  }
});

window.addEventListener('pointerup', (e) => {
  if (e.button === 1) {
    camDragMode = null;
    return;
  }
  if (e.button !== 0 || appState.screen !== 'playing' || appState.exportMode) return;
  if (e.target.closest('#hud-top,#hud-bottom,#inspector-panel,#forecast-panel,#modal-backdrop')) return;

  // Confirm Interceptor directional aim
  if (appState.aimingInterceptor) {
    const { gx, gy, yaw } = appState.aimingInterceptor;
    engine.placeTower('interceptor', gx, gy, yaw, false);
    appState.aimingInterceptor = null;
    appState.dragState = null;
    return;
  }

  // Handle card drop / click-to-place
  if (appState.dragState) {
    const ds = appState.dragState;
    const picked = renderer.pickTileFromClient(e.clientX, e.clientY, !ds.isItem && TOWER_DEFS[ds.kind]?.placement === 'platform');
    if (picked) {
      const prev = engine.previewPlacement(ds.kind, picked.gx, picked.gy, ds.isItem);
      if (prev.ok) {
        if (ds.isItem) {
          engine.useItem(ds.kind, picked.gx, picked.gy, false);
          appState.dragState = null;
        } else if (ds.kind === 'interceptor') {
          appState.aimingInterceptor = { gx: picked.gx, gy: picked.gy, yaw: 0 };
          appState.hoverTile = picked;
          ds.preview = prev;
        } else {
          engine.placeTower(ds.kind, picked.gx, picked.gy, 0, false);
          appState.dragState = null;
        }
      } else if (ds.movedFar) {
        audio.play('denied');
        ui.showToast(prev.reason, 'warn');
        appState.dragState = null;
      } else {
        // Click-and-release directly on card stays armed for click-to-place
      }
    } else if (ds.movedFar) {
      appState.dragState = null;
    }
    return;
  }

  // Regular left click: select tower / enemy / switch node
  const picked = renderer.pickTileFromClient(e.clientX, e.clientY, false);
  const pickedPlat = renderer.pickTileFromClient(e.clientX, e.clientY, true);
  if (pickedPlat) {
    const pt = engine.getTowerAt(pickedPlat.gx, pickedPlat.gy);
    if (pt) {
      audio.play('click');
      appState.selected = { type: 'tower', id: pt.id };
      return;
    }
  }
  if (picked) {
    const t = engine.getTowerAt(picked.gx, picked.gy);
    if (t) {
      audio.play('click');
      appState.selected = { type: 'tower', id: t.id };
      return;
    }
    // Check nearby enemy
    const hitEnemy = engine.enemies.find((en) => !en.dead && Math.hypot(en.x - picked.wx, en.z - picked.wz) < 1.35);
    if (hitEnemy) {
      audio.play('click');
      appState.selected = { type: 'enemy', id: hitEnemy.id };
      return;
    }
    const ns = engine.getNodeAt(picked.gx, picked.gy);
    if (ns) {
      audio.play('click');
      appState.selected = { type: 'node', key: keyOf(picked.gx, picked.gy) };
      return;
    }
    if (engine.getTileChar(picked.gx, picked.gy)) {
      audio.play('click');
      appState.selected = { type: 'tile', gx: picked.gx, gy: picked.gy };
      return;
    }
  }
  appState.selected = null;
});

window.addEventListener('wheel', (e) => {
  if (appState.screen !== 'playing' || appState.exportMode) return;
  if (e.target.closest('#forecast-panel,#inspector-panel,#modal-body')) return;
  renderer.zoom(e.deltaY);
}, { passive: true });

window.addEventListener('keydown', (e) => {
  if (appState.exportMode) return;
  if (e.code === 'Space' && (appState.screen === 'playing' || appState.screen === 'demo')) {
    e.preventDefault();
    engine.paused = !engine.paused;
  } else if (e.key === '1' && (appState.screen === 'playing' || appState.screen === 'demo')) {
    engine.speed = 1;
  } else if (e.key === '2' && (appState.screen === 'playing' || appState.screen === 'demo')) {
    engine.speed = 2;
  } else if (e.key.toLowerCase() === 'h' && appState.screen === 'playing') {
    renderer.resetCamera(false);
  } else if (e.key.toLowerCase() === 'm') {
    audio.toggleMute();
  } else if (e.key === 'Escape') {
    if (appState.dragState || appState.aimingInterceptor) {
      appState.dragState = null;
      appState.aimingInterceptor = null;
    } else {
      ui.closeModal();
    }
  }
});

window.addEventListener('resize', () => renderer.resize());

// ---------- DEMO PLAYBACK ----------
function startInteractiveDemo(demoId) {
  ui.clearToasts();
  const meta = demoDirector.start(demoId, engine, renderer);
  if (!meta) return;
  appState.screen = 'demo';
  appState.selected = null;
  appState.dragState = null;
  appState.aimingInterceptor = null;
  ui.setForecastVisible(false);
  audio.setTheme(engine.map.theme);
}

function exitDemoToMenu() {
  ui.clearToasts();
  demoDirector.activeId = null;
  appState.screen = 'menu';
  engine.paused = false;
  engine.speed = 1;
  engine.reset(engine.mapId, 20261218);
  renderer.loadMap(engine.map);
}

// ---------- FIXED INTERFACE: window.videoExport ----------
window.videoExport = {
  runs: DEMO_IDS,
  async begin(runId, opts = {}) {
    const fps = opts.fps || 30;
    const meta = DEMO_META[runId];
    if (!meta) throw new Error(`Unknown runId: ${runId}`);

    ui.clearToasts();
    appState.exportMode = true;
    appState.exportDemoId = runId;
    appState.exportFps = fps;
    appState.exportSimTime = 0;
    appState.screen = 'demo';
    appState.selected = null;
    appState.dragState = null;
    appState.aimingInterceptor = null;
    ui.setForecastVisible(false);
    ui.closeModal();
    renderer.resize();

    demoDirector.start(runId, engine, renderer);
    // Render frame 0 immediately
    const frames = Math.round(meta.duration * fps) + 1;
    this.renderExportAt(0);
    return { frames };
  },
  renderExportAt(targetTime) {
    const prevExportTime = appState.exportSimTime;
    const FIXED = 1 / 60;
    let demoView = null;
    if (targetTime <= 0) {
      demoView = demoDirector.update(0, engine, renderer, ui);
      dispatchEvents();
    } else {
      while (appState.exportSimTime + FIXED <= targetTime + 1e-6) {
        demoView = demoDirector.update(FIXED, engine, renderer, ui);
        engine.step(FIXED);
        dispatchEvents();
        renderer.tickEffects(FIXED);
        ui.tickToasts(FIXED);
        appState.exportSimTime += FIXED;
      }
      const rem = targetTime - appState.exportSimTime;
      if (rem > 1e-5) {
        demoView = demoDirector.update(rem, engine, renderer, ui);
        engine.step(rem);
        dispatchEvents();
        renderer.tickEffects(rem);
        ui.tickToasts(rem);
        appState.exportSimTime += rem;
      }
    }
    const frameDt = Math.max(0, targetTime - prevExportTime);
    if (!demoView) demoView = demoDirector.update(0, engine, renderer, ui);
    if (demoView?.cam) {
      renderer.setCameraGoal(demoView.cam, true);
      // Re-run cursor projection against final snapped camera so cursor locks dead-center on tile!
      demoView = demoDirector.update(0, engine, renderer, ui);
    }
    const selTower = demoView?.selected?.type === 'tower' ? engine.towers.find((t) => t.id === demoView.selected.id) : null;
    ui.sync(engine, {
      screen: 'demo',
      selected: demoView?.selected || null,
      dragState: demoView?.dragState || null,
      muted: audio.muted,
      aimingInterceptor: false,
    });
    if (demoView) ui.updateDemoOverlay(demoView);
    const hoverTile = demoView?.dragState
      ? (appState.exportDemoId === 'demo-1' ? { gx: 4, gy: 3 } : (appState.exportDemoId === 'demo-2' ? { gx: 4, gy: 1 } : null))
      : null;
    renderer.renderFrame(engine, { hoverTile, selectedTower: selTower, dragState: demoView?.dragState || null }, frameDt, true, frameDt, true);
  },
  async frame(i) {
    const targetTime = i / appState.exportFps;
    this.renderExportAt(targetTime);
    await new Promise((r) => requestAnimationFrame(() => r()));
  },
  end() {
    appState.exportMode = false;
    appState.exportDemoId = null;
    exitDemoToMenu();
  },
};

// Expose safe debug/QA helpers (never affects gameplay)
window.__GAME__ = {
  engine,
  renderer,
  audio,
  getState: () => appState,
  startGame: (id) => {
    appState.screen = 'playing';
    engine.reset(id, 20261218);
    renderer.loadMap(engine.map);
    ui.setForecastVisible(true);
  },
  openCodex: (tab) => ui.openCodex(tab),
  openReport: (win = true) => ui.openEventReport(engine, win),
};

// ---------- MAIN REALTIME LOOP ----------
function tick(now) {
  requestAnimationFrame(tick);
  if (appState.exportMode) return;

  const rawDt = Math.min(0.05, Math.max(0.001, (now - lastFrameTs) / 1000));
  lastFrameTs = now;

  if (appState.screen === 'menu') {
    menuOrbitTime += rawDt;
    const dc = engine.map.defaultCamera;
    renderer.setCameraGoal({
      yaw: Math.sin(menuOrbitTime * 0.14) * 0.42,
      pitch: dc.pitch - 0.1,
      distance: dc.distance * 0.96,
      targetX: 0,
      targetZ: 0.4,
    }, false);
    ui.sync(engine, { screen: 'menu', muted: audio.muted });
    renderer.renderFrame(engine, {}, rawDt, false);
    return;
  }

  if (appState.screen === 'demo') {
    const simDt = engine.paused ? 0 : rawDt * engine.speed;
    const demoView = demoDirector.update(simDt, engine, renderer, ui);
    if (simDt > 0) {
      engine.step(simDt);
      dispatchEvents();
    }
    if (demoView?.cam) renderer.setCameraGoal(demoView.cam, false);
    if (demoView) ui.updateDemoOverlay(demoView);
    const selTower = demoView?.selected?.type === 'tower' ? engine.towers.find((t) => t.id === demoView.selected.id) : null;
    ui.sync(engine, {
      screen: 'demo',
      selected: demoView?.selected || null,
      dragState: demoView?.dragState || null,
      muted: audio.muted,
      aimingInterceptor: false,
    });
    const hoverTile = demoView?.dragState
      ? (demoDirector.activeId === 'demo-1' ? { gx: 4, gy: 3 } : (demoDirector.activeId === 'demo-2' ? { gx: 4, gy: 1 } : null))
      : null;
    renderer.renderFrame(engine, { hoverTile, selectedTower: selTower, dragState: demoView?.dragState || null }, simDt, false, rawDt);
    if (demoView?.done) exitDemoToMenu();
    return;
  }

  // Playing mode
  if (!engine.paused && engine.status === 'playing') {
    const simDt = rawDt * engine.speed;
    let rem = simDt;
    const MAX_STEP = 1 / 45;
    while (rem > 0) {
      const s = Math.min(rem, MAX_STEP);
      engine.step(s);
      rem -= s;
    }
    dispatchEvents();
  }

  const selTower = appState.selected?.type === 'tower' ? engine.towers.find((t) => t.id === appState.selected.id && !t.dead) : null;
  ui.sync(engine, {
    screen: 'playing',
    selected: appState.selected,
    dragState: appState.dragState,
    pointerPos: appState.pointerPos,
    muted: audio.muted,
    aimingInterceptor: !!appState.aimingInterceptor,
  });
  const playDt = (!engine.paused && engine.status === 'playing') ? rawDt * engine.speed : 0;
  renderer.renderFrame(engine, {
    hoverTile: appState.aimingInterceptor ? { gx: appState.aimingInterceptor.gx, gy: appState.aimingInterceptor.gy } : appState.hoverTile,
    selectedTower: selTower,
    dragState: appState.dragState,
  }, playDt, false, rawDt);
}

// Initial map load on boot
renderer.loadMap(engine.map);
requestAnimationFrame(tick);
