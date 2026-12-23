// The three live demonstrations: a prepared battlefield, a few scripted key
// events and the player's gestures. Everything else is ordinary game logic.
// Coordinates are grid tiles [x, z]; times are seconds of demo time.

function kit(game) {
  const tile = ([x, z]) => game.idx(x, z);
  return {
    tile,
    tower(type, at, { dir = 0, branch = null, level = 1, hp } = {}) {
      const tw = game.place(type, tile(at), dir, { free: true });
      if (!tw) throw new Error(`demo setup: cannot place ${type} at ${at}`);
      if (level > 1) game.upgrade(tw.id, branch, { free: true });
      if (hp != null) tw.hp = Math.min(tw.maxHp, tw.maxHp * hp);
      tw.born = -10;
      return tw;
    },
    enemy(type, entry, progress, { hp, ...opts } = {}) {
      const e = game.spawnAt(type, entry, progress, opts);
      if (hp != null) e.hp = e.maxHp * hp;
      return e;
    },
  };
}

export const DEMOS = {
  'demo-1': {
    id: 'demo-1',
    map: 'intranet',
    seed: 11,
    duration: 19.2,
    title: ['实战演示 1', '分段取舍', '隔离一个节点，让一整路敌人改道'],
    ending: ['节点隔离改写了路线', '办公网段得以喘息，但绕行的代价由 DMZ 和业务网段承担'],
    setup(game) {
      const k = kit(game);
      game.waveIndex = 8;
      game.compute = 160; game.intel = 6;
      // office side: thin and already hurting
      k.tower('firewall', [5, 7], { hp: 0.42 });
      k.tower('interceptor', [6, 6], { dir: 3, hp: 0.6 });
      // DMZ and business side: the net the diverted traffic will run into
      k.tower('interceptor', [5, 2], { dir: 1, level: 2, branch: 'suppress' });
      k.tower('interceptor', [14, 2], { dir: 2 });
      k.tower('sandbox', [14, 4]);
      k.tower('interceptor', [14, 8], { dir: 3 });
      k.tower('repair', [2, 4]);
      for (const [type, p, o] of [['worm', 15.4], ['worm', 10.2], ['worm', 9.1], ['worm', 8.3, { hp: 0.8 }]]) k.enemy(type, 'A', p, { replicated: true, ...o });
      k.enemy('worm', 'A', 5.3, { replicated: true });
      k.enemy('worm', 'A', 4.6, { replicated: true });
      k.enemy('flood', 'A', 3.8);
      k.enemy('worm', 'A', 3.0, { replicated: true });
      k.enemy('trojan', 'A', 2.3);
      k.enemy('worm', 'A', 1.6, { replicated: true });
      k.enemy('worm', 'B', 2.4);
      k.enemy('worm', 'B', 1.2);
      k.enemy('ransom', 'B', 0.3);
    },
    events: [
      { t: 2.2, run: (g, k) => { k.enemy('worm', 'A', 0.2); k.enemy('worm', 'A', 0.8); } },
      { t: 3.6, run: (g, k) => { k.enemy('worm', 'A', 0.6); k.enemy('trojan', 'A', 0.0); } },
      { t: 4.9, run: (g, k) => { k.enemy('worm', 'A', 0.9); k.enemy('worm', 'A', 0.3); k.enemy('worm', 'B', 1.0); } },
      { t: 6.2, run: (g, k) => { k.enemy('worm', 'A', 0.5); k.enemy('packer', 'B', 1.5); } },
      { t: 9.8, run: (g, k) => { k.enemy('worm', 'A', 0.5); k.enemy('trojan', 'A', 0.2); k.enemy('worm', 'B', 0.6); } },
    ],
    gestures: [
      { kind: 'deploy', spec: { kind: 'tower', type: 'gate' }, tile: [3, 6], start: 3.0, press: 4.0, drop: 5.6, confirm: 7.8 },
    ],
    camera: [
      { t: 0, home: true },
      { t: 1.4, at: [6, 5.2], r: 0.74, theta: -0.14, phi: 0.72, dur: 1.6 },
      { t: 8.4, at: [5.5, 3.6], r: 0.62, theta: -0.22, phi: 0.78, dur: 1.4 },
      { t: 12.4, at: [10, 3.4], r: 0.68, theta: 0.2, phi: 0.74, dur: 2.0 },
      { t: 17.0, home: true, dur: 1.6 },
    ],
    captions: [
      [1.5, 3.6, '门户网站一路正穿过办公网段——这里的防火墙快撑不住了'],
      [3.8, 5.9, '把网闸拖到西边界节点'],
      [5.9, 8.0, '虚线是确认前的预览：A 路将绕经 DMZ 互联，与 B 路汇合'],
      [8.3, 12.0, '确认隔离：节点前的敌人原地掉头，已经越过的照常前进'],
      [12.4, 16.6, '洪泛团扑向网闸猛撞；改道的敌人一头撞进 DMZ 与业务网段的火力'],
    ],
  },

  'demo-2': {
    id: 'demo-2',
    map: 'backbone',
    seed: 23,
    duration: 19.2,
    title: ['实战演示 2', '旁路直通', '节点失守的瞬间，用协议降级补位'],
    ending: ['网闸失守，路由立即收敛回原数据中心', '降级的链路拖慢了互联网一路，也让伪装现了形'],
    setup(game) {
      const k = kit(game);
      game.waveIndex = 9;
      game.compute = 120; game.intel = 7;
      // spawned before the gate closes, so they are already at its doorstep
      k.enemy('flood', 'B', 4.9);
      k.enemy('flood', 'B', 3.9);
      k.tower('gate', [10, 5], { hp: 0.34 });
      // data centre Y side
      k.tower('interceptor', [16, 9], { dir: 0 });
      k.tower('sandbox', [18, 9]);
      k.tower('firewall', [17, 8], { hp: 0.7 });
      k.tower('interceptor', [16, 10], { dir: 0 });
      // data centre X side: ready for the traffic that comes back
      k.tower('interceptor', [6, 9], { dir: 1, level: 2, branch: 'suppress' });
      k.tower('sandbox', [8, 10]);
      k.tower('interceptor', [9, 8], { dir: 0 });
      k.tower('firewall', [7, 9]);
      k.enemy('worm', 'B', 9.5, { replicated: true });
      k.enemy('worm', 'B', 1.5, { replicated: true });
      for (const p of [11.8, 2.6, 1.4]) k.enemy('worm', 'C', p, { replicated: true });
      k.enemy('ransom', 'C', 13.0);
      for (const p of [17.2, 16.4, 9.4, 8.5, 6.8]) k.enemy('worm', 'A', p, { replicated: true });
      k.enemy('trojan', 'A', 7.7);
      k.enemy('trojan', 'A', 5.9);
    },
    events: [
      { t: 2.4, run: (g, k) => { k.enemy('trojan', 'A', 2.2); k.enemy('worm', 'A', 1.2); k.enemy('worm', 'C', 0.8); k.enemy('worm', 'B', 1.0); } },
      { t: 4.0, run: (g, k) => { k.enemy('worm', 'C', 1.2); k.enemy('worm', 'C', 0.3); k.enemy('worm', 'B', 0.4); } },
      { t: 9.0, run: (g, k) => { k.enemy('worm', 'B', 1.0); k.enemy('worm', 'C', 1.2); k.enemy('packer', 'A', 3.0); } },
    ],
    gestures: [
      { kind: 'deploy', spec: { kind: 'item', type: 'downgrade' }, tile: [17, 6], start: 6.9, press: 7.6, drop: 9.5, hover: 0.8 },
    ],
    camera: [
      { t: 0, home: true },
      { t: 1.4, at: [11, 4.6], r: 0.64, theta: 0.16, phi: 0.74, dur: 1.6 },
      { t: 6.0, at: [12.5, 5.6], r: 0.8, theta: 0.06, phi: 0.66, dur: 1.4 },
      { t: 11.2, at: [9.5, 7.6], r: 0.66, theta: -0.2, phi: 0.76, dur: 2.0 },
      { t: 16.8, home: true, dur: 1.6 },
    ],
    captions: [
      [1.5, 4.2, '网闸隔离着旧专线汇聚节点，C、B 两路被迫改投数据中心 Y'],
      [4.3, 6.5, '洪泛团正在猛撞网闸——节点上的设备同样会被摧毁'],
      [6.7, 8.5, '网闸失守，旁路直通！立刻把协议降级拖向互联网一路'],
      [8.6, 10.9, '放下前先看 3×3 范围：链路降速、伪装现形'],
      [11.1, 16.4, 'C、B 回到数据中心 X，正好进入那里的火力'],
    ],
  },

  'demo-3': {
    id: 'demo-3',
    map: 'airgap',
    seed: 37,
    duration: 19.6,
    title: ['实战演示 3', '蛰影现身', '运维环被锁死时，保住你的防线'],
    ending: ['冗余切换解除了加密，护盾顶住了首领的火力', '蛰影仍在逼近——两个中枢必须互相牵制着守'],
    setup(game) {
      const k = kit(game);
      game.waveIndex = 16;
      game.compute = 150; game.intel = 6;
      k.tower('interceptor', [3, 1], { dir: 2, hp: 0.75 });
      k.tower('sandbox', [5, 2], { hp: 0.8 });
      k.tower('repair', [3, 3]);
      k.tower('interceptor', [3, 7], { dir: 0, level: 2, branch: 'suppress', hp: 0.7 });
      k.tower('interceptor', [3, 10], { dir: 0 });
      k.tower('sandbox', [13, 5]);
      k.tower('interceptor', [13, 9], { dir: 0 });
      k.tower('firewall', [4, 9], { hp: 0.8 });
      const boss = k.enemy('boss_shadow', 'A', 3.4, { hp: 0.3 });
      boss.phase = 3; boss.armor = true; boss.abilityCd = 2.4; boss.rcd = 4.2;
      k.enemy('ransom', 'B', 5.4);
      for (const p of [15.6, 13.8, 12.2]) k.enemy('worm', 'A', p, { replicated: true });
      for (const p of [10.2, 9.0, 1.8]) k.enemy('worm', 'B', p, { replicated: true });
      k.enemy('trojan', 'B', 3.4);
      for (const p of [8.5, 6.0]) k.enemy('worm', 'C', p, { replicated: true });
    },
    events: [
      { t: 5.2, run: (g, k) => { k.enemy('ransom', 'A', 1.0); k.enemy('worm', 'B', 1.0); k.enemy('worm', 'C', 1.0); } },
      { t: 11.0, run: (g, k) => { k.enemy('trojan', 'A', 2.0); k.enemy('worm', 'B', 2.0); k.enemy('worm', 'A', 1.0); } },
    ],
    gestures: [
      { kind: 'select', tile: [3, 3], start: 8.6, at: 9.8 },
      { kind: 'button', selector: '[data-role=skill]', start: 10.1, at: 11.4, run: (g) => { const tw = g.towers.find((t) => t.type === 'repair'); if (tw) g.useSkill(tw.id); } },
      { kind: 'deselect', at: 14.4 },
    ],
    camera: [
      { t: 0, home: true },
      { t: 1.4, at: [6, 4], r: 0.62, theta: -0.18, phi: 0.74, dur: 1.6 },
      { t: 5.2, at: [6, 6], r: 0.82, theta: -0.05, phi: 0.62, dur: 1.4 },
      { t: 8.4, at: [4.6, 3.8], r: 0.55, theta: -0.24, phi: 0.76, dur: 1.3 },
      { t: 14.6, at: [7, 6.5], r: 0.8, theta: 0.12, phi: 0.68, dur: 2.0 },
      { t: 17.8, home: true, dur: 1.4 },
    ],
    captions: [
      [1.5, 4.6, '蛰影进入破坏阶段，正沿运维环向过程控制核心推进'],
      [4.8, 8.2, '它要锁死前方一段链路：所有入侵路线将重新收敛'],
      [8.5, 11.4, '加密锁打瘫了防线——选中修复进程，释放「冗余切换」'],
      [11.6, 14.6, '解除加密、套上护盾：火力重新开口，沙箱与拦截器集中收拾残敌'],
      [14.9, 16.2, '锁死到期，运维环恢复，路线重新收敛'],
      [16.4, 17.8, '蛰影又盯上东环——两座中枢必须分兵互守'],
    ],
  },
};

export const DEMO_IDS = ['demo-1', 'demo-2', 'demo-3'];
export { kit };
