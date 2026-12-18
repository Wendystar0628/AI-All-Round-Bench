// Three choreographed real-time demos matching section 2.13 (total 58s <= 60s at 1x speed!)
import { tileToWorld } from './engine.js';

export const DEMO_IDS = ['demo-1', 'demo-2', 'demo-3'];

export const DEMO_META = {
  'demo-1': { id: 'demo-1', title: '实战演示 1 · 分段取舍', mapId: 'intranet', duration: 18.0, seed: 101 },
  'demo-2': { id: 'demo-2', title: '实战演示 2 · 旁路直通', mapId: 'backbone', duration: 20.0, seed: 202 },
  'demo-3': { id: 'demo-3', title: '实战演示 3 · 蛰影现身', mapId: 'airgap', duration: 20.0, seed: 303 },
};

function lerp(a, b, t) {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}
function smooth(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}
function lerpCam(a, b, t) {
  const s = smooth(t);
  return {
    yaw: lerp(a.yaw, b.yaw, s),
    pitch: lerp(a.pitch, b.pitch, s),
    distance: lerp(a.distance, b.distance, s),
    targetX: lerp(a.targetX, b.targetX, s),
    targetZ: lerp(a.targetZ, b.targetZ, s),
  };
}

export class DemoDirector {
  constructor() {
    this.activeId = null;
    this.elapsed = 0;
    this.fired = new Set();
    this.keyIds = {};
  }

  start(demoId, engine, renderer) {
    const meta = DEMO_META[demoId];
    if (!meta) return null;
    this.activeId = demoId;
    this.elapsed = 0;
    this.fired.clear();
    this.keyIds = {};

    engine.reset(meta.mapId, meta.seed);
    engine.mode = 'demo';
    engine.intel = 60;
    engine.compute = 300;
    engine.waveIndex = demoId === 'demo-3' ? 15 : (demoId === 'demo-2' ? 10 : 5);
    engine.waveActive = true;

    renderer.loadMap(engine.map);
    this.setupScenario(demoId, engine);
    engine.recomputeRoutes(false);
    return meta;
  }

  setupScenario(demoId, engine) {
    if (demoId === 'demo-1') {
      // 分段内网: Office & Business already clashing!
      engine.placeTower('firewall', 5, 5, 0, true);
      const fwB = engine.placeTower('firewall', 11, 4, 0, true);
      const ic1 = engine.placeTower('interceptor', 4, 4, Math.PI * 0.25, true);
      const ic2 = engine.placeTower('interceptor', 10, 2, Math.PI * 0.12, true);
      ic2.facingYaw = Math.PI * 0.5;
      engine.upgradeTower(ic2.id, 'pierce', true);
      engine.placeTower('sandbox', 9, 2, 0, true);
      const rp = engine.placeTower('repair', 7, 3, 0, true);
      fwB.hp = Math.round(fwB.maxHp * 0.72);
      ic1.hp = Math.round(ic1.maxHp * 0.85);
      this.keyIds = { repair: rp.id, fwB: fwB.id };

      // Active balanced enemies on both lanes
      engine.spawnEnemy('worm', 'A', { gx: 2, gy: 3 });
      engine.spawnEnemy('worm', 'A', { gx: 3, gy: 3 });
      engine.spawnEnemy('flooder', 'A', { gx: 5, gy: 4 });
      engine.spawnEnemy('trojan', 'A', { gx: 1, gy: 3 });
      engine.spawnEnemy('worm', 'B', { gx: 13, gy: 3 });
      engine.spawnEnemy('trojan', 'B', { gx: 11, gy: 3 });
      engine.spawnEnemy('ransomware', 'B', { gx: 14, gy: 3 });
    } else if (demoId === 'demo-2') {
      // 骨干流域洪峰: Airgap on N3(8,8) already bruised & besieged by Flooders!
      const gate = engine.placeTower('airgap', 8, 8, 0, true);
      gate.hp = 235;
      const icN = engine.placeTower('interceptor', 7, 2, Math.PI * 0.5, true);
      engine.upgradeTower(icN.id, 'suppress', true);
      const icP = engine.placeTower('interceptor', 6, 2, Math.PI * 0.32, true);
      engine.upgradeTower(icP.id, 'pierce', true);
      const fwN = engine.placeTower('firewall', 8, 2, 0, true);
      engine.upgradeTower(fwN.id, null, true);
      const fwX = engine.placeTower('firewall', 9, 1, 0, true);
      const sbN = engine.placeTower('sandbox', 5, 2, 0, true);
      const rpN = engine.placeTower('repair', 9, 2, 0, true);
      const fwS = engine.placeTower('firewall', 11, 9, 0, true);
      fwN.hp = Math.round(fwN.maxHp * 0.78);
      fwX.hp = Math.round(fwX.maxHp * 0.85);
      this.keyIds = { gate: gate.id, sbN: sbN.id, rpN: rpN.id, fwS: fwS.id };

      // Flooders pounding N3(8,8) + wave surges on A, B, C
      engine.spawnEnemy('flooder', 'B', { gx: 6, gy: 8 });
      engine.spawnEnemy('flooder', 'C', { gx: 7, gy: 9 });
      engine.spawnEnemy('worm', 'C', { gx: 6, gy: 9 });
      engine.spawnEnemy('worm', 'B', { gx: 3, gy: 8 });
      engine.spawnEnemy('trojan', 'A', { gx: 1, gy: 1 });
      engine.spawnEnemy('flooder', 'A', { gx: 2, gy: 1 });
      engine.spawnEnemy('ransomware', 'A', { gx: 0, gy: 1 });
      engine.spawnEnemy('rogueap', 'B', { gx: 2, gy: 8 });
    } else if (demoId === 'demo-3') {
      // 气隙深层第 16 波: 蛰影 + Ransomware + escort!
      const fwN = engine.placeTower('firewall', 11, 2, 0, true);
      engine.upgradeTower(fwN.id, null, true);
      const fwS = engine.placeTower('firewall', 11, 8, 0, true);
      const hp = engine.placeTower('honeypot', 10, 2, 0, true);
      const icN = engine.placeTower('interceptor', 10, 1, -Math.PI * 0.5, true);
      engine.upgradeTower(icN.id, 'pierce', true);
      const icS = engine.placeTower('interceptor', 10, 9, -Math.PI * 0.5, true);
      engine.placeTower('sandbox', 6, 1, 0, true);
      const rp = engine.placeTower('repair', 11, 1, 0, true);
      fwN.hp = Math.round(fwN.maxHp * 0.65);
      icN.hp = Math.round(icN.maxHp * 0.72);
      this.keyIds = { repair: rp.id, fwN: fwN.id, icN: icN.id, hp: hp.id };

      const boss = engine.spawnEnemy('zheying', 'A', { gx: 5, gy: 2, hp: 1650, noScale: true });
      boss.bossPhase = 2;
      boss.revealed = true;
      boss.armorPct = 0.25;
      this.keyIds.boss = boss.id;

      engine.spawnEnemy('ransomware', 'B', { gx: 8, gy: 1 });
      engine.spawnEnemy('ransomware', 'A', { gx: 4, gy: 3 });
      engine.spawnEnemy('trojan', 'B', { gx: 8, gy: 2 });
      engine.spawnEnemy('flooder', 'C', { gx: 8, gy: 8 });
      engine.spawnEnemy('worm', 'C', { gx: 9, gy: 8 });
      engine.spawnEnemy('rogueap', 'A', { gx: 2, gy: 5 });
    }
  }

  once(key, cond, fn) {
    if (cond && !this.fired.has(key)) {
      this.fired.add(key);
      fn();
    }
  }

  // Called deterministically each simulation step (dt = 1/60 or variable real dt during live playback)
  update(dt, engine, renderer, ui) {
    if (!this.activeId) return null;
    const t = (this.elapsed += dt);
    const meta = DEMO_META[this.activeId];
    const progress = Math.min(1, t / meta.duration);

    let subtitle = '';
    let cam = engine.map.defaultCamera;
    let cursorX = window.innerWidth * 0.5;
    let cursorY = window.innerHeight * 0.5;
    let cursorVisible = false;
    let dragLabel = null;
    let clickPulse = false;
    let dragState = null;
    let selected = null;

    if (this.activeId === 'demo-1') {
      // Mid-wave spawns to keep fight evenly balanced
      this.once('d1_w1', t >= 2.2, () => {
        engine.spawnEnemy('worm', 'A', { gx: 0, gy: 3 });
        engine.spawnEnemy('worm', 'A', { gx: 1, gy: 3 });
        engine.spawnEnemy('flooder', 'B', { gx: 15, gy: 3 });
      });
      this.once('d1_w2', t >= 5.5, () => {
        engine.spawnEnemy('trojan', 'A', { gx: 0, gy: 3 });
        engine.spawnEnemy('ransomware', 'A', { gx: 1, gy: 3 });
        engine.spawnEnemy('worm', 'B', { gx: 16, gy: 3 });
      });
      this.once('d1_w3', t >= 10.5, () => {
        engine.spawnEnemy('worm', 'A', { gx: 1, gy: 3 });
        engine.spawnEnemy('rogueap', 'B', { gx: 16, gy: 3 });
      });

      const overview = { yaw: 0.0, pitch: 0.90, distance: 35.5, targetX: 0, targetZ: 0.3 };
      const focusN1 = { yaw: -0.22, pitch: 0.72, distance: 20.5, targetX: -6.2, targetZ: -3.6 };
      const focusDMZ = { yaw: 0.14, pitch: 0.74, distance: 22.0, targetX: 0.8, targetZ: -4.2 };
      const settle = { yaw: 0.06, pitch: 0.82, distance: 27.5, targetX: 0.5, targetZ: -2.5 };

      const cardPos = ui.getCardCenter('airgap');
      const n1World = tileToWorld(engine.map, 4, 3);
      const n1Screen = renderer.worldToScreen(n1World.x, 0.2, n1World.z);

      if (t < 2.2) {
        subtitle = '分段内网：入口 A 与 B 分路直扑核心数据库，办公与业务防线同时承压。';
        cam = overview;
      } else if (t < 4.0) {
        subtitle = '准备收拢入侵路线：拖起【网闸】卡片……';
        cam = lerpCam(overview, focusN1, (t - 2.2) / 1.8);
        cursorVisible = true;
        const p = smooth((t - 2.5) / 1.3);
        cursorX = lerp(window.innerWidth * 0.62, cardPos.x, p);
        cursorY = lerp(window.innerHeight * 0.52, cardPos.y, p);
        if (t > 3.85) clickPulse = true;
      } else if (t < 6.4) {
        subtitle = '将【网闸】拖至西边界节点 N1，实时预览各入口路由变化。';
        cam = focusN1;
        cursorVisible = true;
        dragLabel = '网闸 (节点隔离)';
        const p = smooth((t - 4.0) / 2.2);
        cursorX = lerp(cardPos.x, n1Screen.x, p);
        cursorY = lerp(cardPos.y, n1Screen.y, p);
      } else if (t < 9.2) {
        subtitle = '预览清晰可见：入口 A 放弃办公网段，改走【DMZ 互联】与入口 B 汇流！';
        cam = lerpCam(focusN1, focusDMZ, (t - 6.4) / 2.8);
        cursorVisible = true;
        dragLabel = '网闸 · 预计改道：入口A → DMZ互联';
        cursorX = n1Screen.x;
        cursorY = n1Screen.y;
        dragState = {
          kind: 'airgap',
          isItem: false,
          preview: engine.previewPlacement('airgap', 4, 3, false),
        };
      } else if (t < 14.5) {
        this.once('d1_place', true, () => {
          engine.placeTower('airgap', 4, 3, 0, true);
        });
        subtitle = '确认隔离！办公网段内的敌群立即掉头北上，在 DMZ 与 B 汇流交战。';
        cam = lerpCam(focusDMZ, settle, (t - 9.2) / 5.3);
        if (t < 9.65) {
          cursorVisible = true;
          cursorX = n1Screen.x;
          cursorY = n1Screen.y;
          clickPulse = t < 9.36;
        }
      } else {
        subtitle = '沙箱显形木马、拦截器贯穿支援，防线成功承受汇流冲击并反制敌方。';
        cam = settle;
      }
    } else if (this.activeId === 'demo-2') {
      this.once('d2_w1', t >= 3.2, () => {
        engine.spawnEnemy('flooder', 'C', { gx: 6, gy: 10 });
        engine.spawnEnemy('worm', 'B', { gx: 2, gy: 8 });
        engine.spawnEnemy('trojan', 'A', { gx: 0, gy: 1 });
      });
      this.once('d2_w2', t >= 8.2, () => {
        engine.spawnEnemy('worm', 'C', { gx: 6, gy: 9 });
        engine.spawnEnemy('worm', 'A', { gx: 1, gy: 1 });
        engine.spawnEnemy('worm', 'A', { gx: 2, gy: 1 });
        engine.spawnEnemy('ransomware', 'A', { gx: 0, gy: 1 });
      });
      this.once('d2_break', t >= 6.8, () => {
        // Ensure dramatic breach right on cue!
        const gate = engine.towers.find((x) => x.id === this.keyIds.gate && !x.dead);
        if (gate) engine.damageTower(gate, 9999, null, false);
      });

      const overview = { yaw: 0.0, pitch: 0.90, distance: 37.0, targetX: 0, targetZ: 0.25 };
      const focusNode = { yaw: -0.25, pitch: 0.72, distance: 20.0, targetX: -1.2, targetZ: 5.2 };
      const followBridge = { yaw: 0.22, pitch: 0.74, distance: 22.5, targetX: -2.0, targetZ: -1.2 };
      const focusA = { yaw: -0.18, pitch: 0.74, distance: 21.5, targetX: -6.5, targetZ: -6.2 };

      const cardPos = ui.getCardCenter('downgrade');
      const aWorld = tileToWorld(engine.map, 4, 1);
      const aScreen = renderer.worldToScreen(aWorld.x, 0.2, aWorld.z);

      if (t < 2.2) {
        subtitle = '骨干流域洪峰：网闸正在南汇聚节点死守，牵制 B、C 两路流量。';
        cam = overview;
      } else if (t < 6.8) {
        subtitle = '洪泛团脱离路线猛击南汇聚节点——网闸耐久急剧下降！';
        cam = lerpCam(overview, focusNode, Math.min(1, (t - 2.2) / 1.8));
      } else if (t < 10.6) {
        subtitle = '网闸被冲垮！节点恢复【旁路直通】，C、B 路线重回旧专线扑向数据中心 X！';
        cam = lerpCam(focusNode, followBridge, Math.min(1, (t - 6.8) / 2.2));
      } else if (t < 13.0) {
        subtitle = '北岸互联网 A 压境！拖出道具【协议降级】准备迟滞 A 路锋线。';
        cam = lerpCam(followBridge, focusA, (t - 10.6) / 2.4);
        cursorVisible = true;
        const p = smooth((t - 11.0) / 1.6);
        cursorX = lerp(cardPos.x, aScreen.x, p);
        cursorY = lerp(cardPos.y, aScreen.y, p);
        dragLabel = '协议降级';
      } else if (t < 15.0) {
        subtitle = '预览范围覆盖北干线——确认后链路降速 45% 并立即显形伪装木马！';
        cam = focusA;
        cursorVisible = true;
        cursorX = aScreen.x;
        cursorY = aScreen.y;
        dragLabel = '协议降级 · 减速45% + 显形';
        dragState = {
          kind: 'downgrade',
          isItem: true,
          preview: engine.previewPlacement('downgrade', 4, 1, true),
        };
      } else {
        this.once('d2_down', true, () => {
          engine.useItem('downgrade', 4, 1, true);
        });
        subtitle = '协议降级生效！伪装木马现形被拦截器压制，北岸与旧专线同步激战！';
        cam = lerpCam(focusA, followBridge, Math.min(1, (t - 15.0) / 4.2));
        if (t < 15.4) {
          cursorVisible = true;
          cursorX = aScreen.x;
          cursorY = aScreen.y;
          clickPulse = t < 15.16;
        }
      }
    } else if (this.activeId === 'demo-3') {
      this.once('d3_tele', t >= 3.0, () => {
        const boss = engine.enemies.find((e) => e.id === this.keyIds.boss && !e.dead);
        engine.triggerBossLockdown(boss, 9, 2, 14.0, 'lock', 2.4);
      });
      this.once('d3_enc', t >= 7.2, () => {
        const fw = engine.towers.find((x) => x.id === this.keyIds.fwN && !x.dead);
        const ic = engine.towers.find((x) => x.id === this.keyIds.icN && !x.dead);
        if (fw) engine.damageTower(fw, 45, null, true);
        if (ic) engine.damageTower(ic, 35, null, true);
      });
      this.once('d3_w1', t >= 5.0, () => {
        engine.spawnEnemy('worm', 'A', { gx: 2, gy: 5 });
        engine.spawnEnemy('trojan', 'B', { gx: 8, gy: 1 });
        engine.spawnEnemy('flooder', 'C', { gx: 8, gy: 9 });
      });

      const overview = { yaw: 0.0, pitch: 0.92, distance: 39.8, targetX: 0, targetZ: 0.75 };
      const focusBoss = { yaw: -0.14, pitch: 0.94, distance: 23.5, targetX: 2.0, targetZ: -6.2 };
      const focusDef = { yaw: -0.12, pitch: 0.92, distance: 24.0, targetX: 3.4, targetZ: -6.0 };

      const rpWorld = tileToWorld(engine.map, 11, 1);
      const rpScreen = renderer.worldToScreen(rpWorld.x, 1.0, rpWorld.z);
      const skillBtnPos = ui.getButtonCenter('[data-insp-skill]');

      if (t < 2.6) {
        subtitle = '气隙深层第 16 波：蛰影突入北运维环，双方火力全面交锋。';
        cam = overview;
      } else if (t < 5.6) {
        subtitle = '高危预警！蛰影蓄力锁定北运维环 (9,2)，即将强行锁死路段！';
        cam = lerpCam(overview, focusBoss, Math.min(1, (t - 2.6) / 1.8));
      } else if (t < 9.5) {
        subtitle = '运维环被锁死！各入口路由实时重新收敛，勒索者趁机加密核心防线！';
        cam = lerpCam(focusBoss, focusDef, (t - 5.6) / 3.9);
      } else if (t < 11.4) {
        subtitle = '前线防火墙与拦截器被加密停机——移动光标选中【修复进程】！';
        cam = focusDef;
        cursorVisible = true;
        const p = smooth((t - 9.6) / 1.4);
        cursorX = lerp(window.innerWidth * 0.45, rpScreen.x, p);
        cursorY = lerp(window.innerHeight * 0.42, rpScreen.y, p);
        if (t > 11.05) clickPulse = true;
      } else if (t < 13.6) {
        selected = { type: 'tower', id: this.keyIds.repair };
        subtitle = '点击右侧【冗余切换】主动技能，解除加密并为周围友塔张开护盾！';
        cam = focusDef;
        cursorVisible = true;
        const p = smooth((t - 11.4) / 1.8);
        cursorX = lerp(rpScreen.x, skillBtnPos.x, p);
        cursorY = lerp(rpScreen.y, skillBtnPos.y, p);
        if (t > 13.35) clickPulse = true;
      } else {
        this.once('d3_skill', true, () => {
          engine.activateTowerSkill(this.keyIds.repair);
        });
        selected = { type: 'tower', id: this.keyIds.repair };
        subtitle = '冗余切换启动！护盾屏障笼罩北运维环，加密解除，防线重获主动！';
        cam = lerpCam(focusDef, focusBoss, Math.min(1, (t - 13.6) / 4.5));
      }
    }

    return {
      title: meta.title,
      subtitle,
      progress,
      cam,
      cursorX,
      cursorY,
      cursorVisible,
      dragLabel,
      clickPulse,
      dragState,
      selected,
      done: t >= meta.duration,
    };
  }
}
