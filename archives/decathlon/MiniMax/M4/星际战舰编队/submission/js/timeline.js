'use strict';
/* 全局时间线：所有状态都是全局时间 t 的纯函数（可任意定位、确定性导出） */
(function (VS) {
  const M = VS.M, m4 = M.m4, r3 = M.r3, v3 = M.v3;
  const T = VS.T = { DUR: 80 };
  let W = null;

  // ================= 航速与航程 =================
  const VK = [[0, 280], [12, 150], [44, 150], [48, 35], [63, 35], [67, 60], [80, 280]];
  function speed(t) {
    t = ((t % 80) + 80) % 80;
    for (let i = 0; i < VK.length - 1; i++) {
      const a = VK[i], b = VK[i + 1];
      if (t <= b[0]) return M.lerp(a[1], b[1], M.smooth((t - a[0]) / (b[0] - a[0])));
    }
    return VK[VK.length - 1][1];
  }
  const S_TAB = (function () {
    const n = 80 * 60, a = new Float32Array(n + 1); let s = 0;
    for (let i = 0; i < n; i++) { a[i] = s; s += speed((i + 0.5) / 60) / 60; }
    a[n] = s; return a;
  })();
  const D = S_TAB[S_TAB.length - 1];
  function travel(t) {
    const n = S_TAB.length - 1, loops = Math.floor(t / 80), r = t - loops * 80, f = r * 60;
    const i = Math.min(n - 1, Math.floor(f));
    return loops * D + M.lerp(S_TAB[i], S_TAB[i + 1], f - i);
  }
  T.travel = travel; T.D = D; T.speed = speed;

  // ================= 事件时刻 =================
  const EV = {
    charge0: 48.0, beam0: 49.8, beam1: 55.6,
    pulse0: 50.5, ciws0: 51.4, missile0: 52.0, missile1: 56.2,
    shield0: 64.0, fireEnd: 59.6
  };
  T.EV = EV;

  // 舰船编队
  const GUARD_POS = [[-440, 70, -240], [440, -50, -300], [-540, -130, 130], [540, 140, 70], [-400, 200, -560], [400, -190, -620],
  [-660, 30, -480], [670, -100, -520], [-340, -210, 330], [350, 220, 340], [-720, 250, -150], [740, -240, -180],
  [-500, -70, -900], [520, 110, -950]];
  const VANGUARD_POS = [[-110, 150, 900], [280, 120, 1000], [-700, -150, 1050], [700, 170, 1100], [-1000, 80, 1350], [1000, -130, 1400],
  [-320, 320, 1250], [340, -340, 1300], [-1350, -100, 1650], [1350, 120, 1700], [-800, 330, 1750], [820, -350, 1800],
  [-1150, 230, 2100], [1180, -230, 2150], [-500, -300, 2000], [520, 300, 2050], [-1600, 60, 1150], [1620, -70, 1100],
  [-1500, -280, 2400], [1520, 300, 2450]];

  // 陨石群（相对群中心）
  const ROCKS = [
    { R: 92, K: 12, off: [0, 0, 0], kind: 'beam', seed: 11 },
    { R: 82, K: 10, off: [-430, 150, 120], kind: 'missile', seed: 23 },
    { R: 76, K: 9, off: [420, -120, -60], kind: 'missile', seed: 37 },
    { R: 54, K: 6, off: [-160, 300, -140], kind: 'pulse', seed: 41 },
    { R: 50, K: 6, off: [230, 260, 150], kind: 'pulse', seed: 53 },
    { R: 46, K: 5, off: [-520, -140, -80], kind: 'pulse', seed: 67 },
    { R: 44, K: 5, off: [480, 180, 200], kind: 'pulse', seed: 71 },
    { R: 32, K: 4, off: [-250, -240, 160], kind: 'ciws', seed: 83 },
    { R: 28, K: 4, off: [140, -290, -100], kind: 'ciws', seed: 97 },
    { R: 26, K: 3, off: [330, 30, 300], kind: 'ciws', seed: 101 },
    { R: 24, K: 3, off: [-360, -20, 280], kind: 'ciws', seed: 113 },
    { R: 22, K: 3, off: [-80, 190, 340], kind: 'ciws', seed: 127 },
    { R: 20, K: 2, off: [560, -260, -180], kind: 'ciws', seed: 131 },
    { R: 18, K: 2, off: [-620, 240, 220], kind: 'ciws', seed: 149 },
    { R: 16, K: 1, off: [80, -130, 380], kind: 'none', seed: 151 },
    { R: 14, K: 1, off: [-150, 60, -300], kind: 'none', seed: 163 }
  ];
  const CLUSTER_POS = [0, 0, 1900];
  function clusterPos(t, prev) {
    const d = travel(t) - travel(48) + (prev ? D : 0);
    return [CLUSTER_POS[0], CLUSTER_POS[1], CLUSTER_POS[2] - d];
  }
  T.clusterPos = clusterPos;

  // ================= 构建世界 =================
  T.build = async function (progress) {
    const R = VS.R; const T0 = performance.now();
    W = { ships: [], fxData: new Float32Array(R.fxMax * 15) };
    const P = async (s) => { console.log('[build] ' + s + ' @' + Math.round(performance.now() - T0)); if (progress) await progress(s); };

    await P('旗舰');
    const fl = VS.buildFlagship();
    VS.buildInteriors(fl.grid, fl.info);
    W.flag = { grid: fl.grid, info: fl.info, mesh: R.mesh(fl.grid) };
    W.flag.shield = shieldOf(fl.grid, 4, 14);

    await P('护卫舰');
    const gd = VS.buildGuard(), vg = VS.buildVanguard();
    const gMesh = R.mesh(gd.grid), vMesh = R.mesh(vg.grid);
    const gShield = shieldOf(gd.grid, 3, 8), vShield = shieldOf(vg.grid, 3, 8);
    const rnd = M.rng(4242);
    GUARD_POS.forEach((p, i) => {
      const sp = v3.norm([p[0], p[1] * 0.4, p[2] * 0.15]);
      W.ships.push({ type: 'guard', base: p, spread: v3.scale(sp, 110 + rnd() * 60), ph: rnd() * 6.28, mesh: gMesh, shield: gShield,
        info: gd.info, m: m4.create(), shieldT0: EV.shield0 + 0.5 + i * 0.13, center: [0, 0, 0], halfLen: 90 });
    });
    VANGUARD_POS.forEach((p, i) => {
      const sp = v3.norm([p[0], p[1] * 0.4, 0]);
      W.ships.push({ type: 'vanguard', base: p, spread: v3.scale(sp, 150 + rnd() * 90), ph: rnd() * 6.28, mesh: vMesh, shield: vShield,
        info: vg.info, m: m4.create(), shieldT0: EV.shield0 + 1.1 + i * 0.11, center: [0, 0, 0], halfLen: 100 });
    });
    W.flag.shieldT0 = EV.shield0; W.flag.center = W.flag.shield.center; W.flag.halfLen = W.flag.shield.halfLen;
    W.flag.m = m4.create();

    await P('武器');
    const tb = VS.buildTurretBase(), tbr = VS.buildTurretBarrel(), cw = VS.buildCIWS(), ms = VS.buildMissile(), sh = VS.buildShuttle();
    W.turretBase = R.mesh(tb.grid); W.turretBarrel = R.mesh(tbr.grid); W.ciwsMesh = R.mesh(cw.grid);
    W.missileMesh = R.mesh(ms.grid); W.shuttleMesh = R.mesh(sh.grid);
    W.shuttleInfo = sh.info;

    // 脉冲炮台
    W.turrets = fl.info.turrets.map((t, i) => ({
      base: t.pos, out: v3.norm(t.out), m: m4.create(), mb: m4.create(), i: i,
      target: 3 + (i % 4), phase: (i % 6) * 0.35, aim: v3.norm([0, 0, 1]), deploy: 0
    }));

    // 近防炮
    W.ciws = [];
    W.ships.forEach((s, si) => {
      if (s.type !== 'guard') return;
      s.info.ciws.forEach((c, k) => {
        W.ciws.push({ ship: s, local: c.pos, m: m4.create(), target: 7 + ((si + k) % 7), ph: ((si * 3 + k * 5) % 9) * 0.22, aim: v3.norm([0, 0, 1]), flash: 0 });
      });
    });

    // 导弹
    W.missiles = [];
    const vans = W.ships.filter(s => s.type === 'vanguard');
    for (let i = 0; i < 24; i++) {
      const s = vans[(i * 5 + 1) % vans.length];
      const pod = s.info.pods[i % 2];
      const tgt = (i % 2) ? 1 : 2;
      W.missiles.push({ ship: s, local: pod.pos, t0: EV.missile0 + i * 0.17, dur: 2.7 + (i % 5) * 0.16, target: tgt,
        ctrl: [(i % 2 ? -1 : 1) * (200 + (i * 37) % 260), 160 + (i * 53) % 240, 0], m: m4.create(), hit: 0 });
    }

    await P('小艇');
    W.shuttles = [];
    const berths = fl.info.berths;
    [1, 4, 6].forEach(i => W.shuttles.push({ parked: true, pos: berths[i].pos, m: m4.create() }));
    const SK = [
      [[0, -420, -20, -260], [6, -520, -40, -120], [14, -640, -10, 60], [20, -600, 20, 180], [24, -480, -20, -120], [28, -330, -28, -90],
      [31, -210, -30, -30], [33.5, -130, -32, 0], [36, -80, -36, 70], [38.5, -62, -38, 150], [41, -50, -40, 210], [44, 20, -58, 215],
      [47, 40, -64, 207], [58, 40, -64, 207], [61, -20, -55, 200], [64, -120, -40, 160], [67, -230, -32, 60], [70, -330, -28, -40],
      [74, -420, -22, -160], [80, -420, -20, -260]],
      [[0, 40, -64, -129], [30, 40, -64, -129], [33, 10, -58, -125], [36, -70, -45, -90], [38.5, -150, -35, -60], [41, -260, -30, -40],
      [45, -420, -60, 100], [52, -600, -20, 400], [60, -500, 40, 700], [68, -420, 40, 300], [72, -330, -20, -20], [75, -200, -30, -80],
      [77.5, -100, -40, -120], [79, -20, -55, -128], [80, 40, -64, -129]],
      [[0, -320, 120, 950], [10, -160, 90, 1150], [20, 140, 70, 1180], [30, 340, 100, 950], [40, 400, 150, 600], [50, 300, 175, 330],
      [60, 100, 215, 150], [70, -200, 185, 400], [80, -320, 120, 950]],
      [[0, 320, -80, -520], [12, 360, 0, -300], [24, 340, 80, -80], [36, 380, 60, 200], [48, 420, -20, 100], [60, 400, -70, -200],
      [72, 340, -90, -420], [80, 320, -80, -520]],
      [[0, 40, -64, -45], [10, 40, -64, -45], [13, -20, -55, -50], [16, -150, -40, -70], [19, -300, -30, -100], [24, -480, 0, -300],
      [32, -600, 40, -100], [40, -560, 60, 300], [48, -420, 30, 600], [56, -380, -10, 300], [62, -330, -25, 20], [66, -220, -32, -60],
      [69, -120, -40, -100], [72, -30, -55, -90], [75, 20, -60, -50], [78, 40, -64, -45], [80, 40, -64, -45]]
    ];
    SK.forEach((keys, i) => {
      W.shuttles.push({ keys: keys.map(k => ({ t: k[0], v: [k[1], k[2], k[3]] })), m: m4.create(), i: i });
    });

    await P('舰内装置');
    W.rings = [];
    [[46, 8, 5, -82, 0.22], [58, 9, 6, -34, -0.16], [52, 8, 5, 14, 0.19], [62, 10, 6, 62, -0.13]].forEach((r, i) => {
      W.rings.push({ mesh: R.mesh(VS.buildReactorRing(r[0], r[1], r[2], i)), y: r[3], sp: r[4], m: m4.create() });
    });
    W.clampMesh = R.mesh(VS.buildClamp());
    W.clamps = fl.info.clamps.map(c => ({ pos: c.pos, s: c.s, i: c.i, m: m4.create() }));
    W.blockMesh = R.mesh(VS.buildEnergyBlock());
    // 舰桥全息
    W.holo = { flag: R.mesh(holoGrid(12, 3, 4)), guard: R.mesh(holoGrid(3, 2, 2)), van: R.mesh(holoGrid(3, 2, 3)), list: [] };
    const hr = M.rng(99);
    W.holo.list.push({ mesh: W.holo.flag, p: [0, 0, 0], s: 1 });
    for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.4, r = 6 + (i % 2) * 2.5; W.holo.list.push({ mesh: W.holo.guard, p: [Math.cos(a) * r, (hr() - 0.5) * 1.6, Math.sin(a) * r - 2], s: 1 }); }
    for (let i = 0; i < 8; i++) { const a = i * 0.785 + 0.2, r = 10 + (i % 3) * 2; W.holo.list.push({ mesh: W.holo.van, p: [Math.cos(a) * r, (hr() - 0.5) * 2, Math.sin(a) * r + 4], s: 1 }); }

    await P('陨石');
    W.rocks = ROCKS.map(r => {
      const rock = VS.buildRock(r.seed, r.R, r.K);
      rock.frags.forEach(f => { f.mesh = R.createMesh(f.mesh); });
      return Object.assign({}, r, rock);
    });
    // 碎片运动参数
    const fr = M.rng(777);
    W.rocks.forEach((rock, ri) => {
      const n = rock.frags.length;
      // 命中点：朝向舰首方向的一侧
      const imp = [rock.off[0] + (fr() - 0.5) * rock.R * 0.5, rock.off[1] + (fr() - 0.5) * rock.R * 0.5, rock.off[2] - rock.R * 0.8];
      rock.imp = imp;
      const t0 = rock.kind === 'beam' ? 50.2 : rock.kind === 'pulse' ? 52.6 : rock.kind === 'ciws' ? 53.0 : rock.kind === 'missile' ? 55.2 : 1e9;
      const span = rock.kind === 'beam' ? 4.6 : rock.kind === 'pulse' ? 5.4 : rock.kind === 'ciws' ? 6.2 : 4.2;
      rock.frags.forEach((f, k) => {
        const d = v3.sub(f.center, imp);
        const dist = v3.len(d);
        let dir = dist > 1 ? v3.scale(d, 1 / dist) : v3.norm([fr() - 0.5, fr() - 0.5, fr() - 0.5]);
        // 沿裂面分离：加入切向分量
        dir = v3.norm([dir[0] + (fr() - 0.5) * 0.5, dir[1] + (fr() - 0.5) * 0.5, dir[2] + (fr() - 0.5) * 0.4]);
        let sp = (rock.kind === 'beam' ? 14 : 18) + fr() * (rock.kind === 'beam' ? 22 : 34) + (f.size < 4000 ? 25 : 0);
        if (rock.kind === 'beam') dir = v3.norm([dir[0], dir[1], dir[2] * 0.4 + 0.35]);
        f.vel = v3.scale(dir, sp);
        f.axis = v3.norm([fr() - 0.5, fr() - 0.5, fr() - 0.5]);
        f.spin = (0.15 + fr() * 0.5) * (f.size < 4000 ? 2.2 : 1) * (fr() < 0.5 ? -1 : 1);
        f.t0 = t0 + (k / Math.max(1, n - 1)) * span + (fr() - 0.5) * 0.25;
        f.rock = rock;
      });
    });
    W.debris = [];
    W.debrisMeshes = VS.buildDebris().map(m => R.createMesh(m));
    const dr = M.rng(31337);
    W.rocks.forEach((rock, ri) => {
      if (rock.kind === 'none') return;
      const cnt = rock.kind === 'beam' ? 46 : rock.kind === 'missile' ? 30 : rock.kind === 'pulse' ? 22 : 16;
      for (let i = 0; i < cnt; i++) {
        const d = v3.norm([dr() - 0.5, dr() - 0.5, dr() - 0.5]);
        const p = v3.add(rock.off, v3.scale(d, rock.R * (0.6 + dr() * 0.5)));
        const sp = 40 + dr() * 110;
        W.debris.push({
          mesh: W.debrisMeshes[Math.floor(dr() * W.debrisMeshes.length)], p: p,
          vel: v3.add(v3.scale(d, sp), [0, 0, rock.kind === 'beam' ? 30 : 0]),
          axis: v3.norm([dr() - 0.5, dr() - 0.5, dr() - 0.5]), spin: (dr() - 0.5) * 6,
          t0: (rock.kind === 'beam' ? 50.3 : rock.kind === 'pulse' ? 52.8 : rock.kind === 'ciws' ? 53.2 : 55.4) + dr() * (rock.kind === 'beam' ? 4.6 : 5.5),
          life: 9 + dr() * 9, m: m4.create()
        });
      }
    });
    // 远景/中景陨石带
    W.field = [];
    const fsz = [[10, 3], [16, 3], [24, 3], [34, 2], [48, 2], [64, 1]];
    const fmeshes = fsz.map(([r, n]) => { const arr = []; for (let i = 0; i < n; i++) arr.push(R.createMesh(VS.buildRock(500 + r * 7 + i * 13, r, 1).frags[0].mesh)); return arr; });
    const gr = M.rng(8888);
    for (let i = 0; i < 34; i++) {
      const k = Math.floor(gr() * fsz.length);
      const ang = gr() * 6.283, rad = 900 + gr() * 2600;
      W.field.push({
        mesh: fmeshes[k][Math.floor(gr() * fmeshes[k].length)], x: Math.cos(ang) * rad, y: Math.sin(ang) * rad * 0.55 + (gr() - 0.5) * 300,
        z0: gr() * D, r: fsz[k][0], rot: r3.euler(gr() * 6, gr() * 6, gr() * 6), spin: (gr() - 0.5) * 0.15, m: m4.create()
      });
    }
    // 尘埃
    W.dust = [];
    const dz = M.rng(12345);
    for (let i = 0; i < 1400; i++) W.dust.push([dz() * 2600, dz() * 2600, dz() * 2600, 0.6 + dz() * 1.6, dz()]);

    // 航道避让：碎片不得穿过舰船
    avoid();
    await P('完成');
    return W;
  };
  T.world = () => W;

  function holoGrid(a, b, c) {
    const g = new VS.VoxGrid(-20, -8, -20, 40, 16, 40);
    const m = VS.MAT.HOLO;
    g.box(-a / 2, -b / 2, -c / 2, a / 2, b / 2, c / 2, m);
    for (const s of [-1, 1]) g.box(Math.min(s * a * 0.2, s * a * 0.42), -b / 2, c / 2, Math.max(s * a * 0.2, s * a * 0.42), b / 2, c / 2 + 3, m);
    return g;
  }
  function shieldOf(grid, level, margin) {
    const s = VS.buildShield(grid, level, margin);
    s.mesh = VS.R.createShield(s.dirs, s.rads, s.idx);
    return s;
  }

  // 碎片/舰船/镜头 航道避让
  function avoid() {
    const ships = W.ships.map(s => ({ x: s.base[0], y: s.base[1], z: s.base[2], r: 120 }));
    ships.push({ x: 0, y: 20, z: -600, r: 260 }, { x: 0, y: 20, z: -300, r: 300 }, { x: 0, y: 20, z: 0, r: 260 }, { x: 0, y: 20, z: 300, r: 280 }, { x: 0, y: 20, z: 520, r: 220 });
    const camPts = [];
    for (let t = 47.5; t < 80; t += 0.2) { const c = camera(t); camPts.push({ x: c.pos[0], y: c.pos[1], z: c.pos[2], r: 85, t: t }); }
    for (let t = 0; t < 13; t += 0.2) { const c = camera(t); camPts.push({ x: c.pos[0], y: c.pos[1], z: c.pos[2], r: 85, t: t + 80 }); }
    let fixed = 0;
    for (const rock of W.rocks) {
      for (const f of rock.frags) {
        for (let it = 0; it < 30; it++) {
          let bad = false;
          for (let t = f.t0; t < 80; t += 0.2) {
            const cp = clusterPos(t, false);
            const x = cp[0] + rock.off[0] + f.center[0] + f.vel[0] * (t - f.t0);
            const y = cp[1] + rock.off[1] + f.center[1] + f.vel[1] * (t - f.t0);
            const z = cp[2] + rock.off[2] + f.center[2] + f.vel[2] * (t - f.t0);
            for (const s of ships) {
              if (Math.abs(z - s.z) < s.r + f.radius + 40 && Math.hypot(x - s.x, y - s.y) < s.r + f.radius + 30) { bad = true; break; }
            }
            if (bad) break;
            for (const c of camPts) {
              if (Math.abs(t - c.t) < 0.3 && Math.hypot(x - c.x, y - c.y, z - c.z) < c.r + f.radius) { bad = true; break; }
            }
            if (bad) break;
          }
          if (!bad) break;
          const ang = Math.atan2(f.vel[1], f.vel[0]) + 0.8;
          const sp = it < 20 ? Math.hypot(f.vel[0], f.vel[1]) * 1.15 + 8 : Math.hypot(f.vel[0], f.vel[1]) * 0.5;
          f.vel = [Math.cos(ang) * sp, Math.sin(ang) * sp, f.vel[2]];
          fixed++;
        }
      }
    }
    T.avoidFixed = fixed;
  }

  // ================= 镜头 =================
  // 长镜头：开火 → 护盾 → 加速 → 回到开头的舰外揭示 → 进入舰桥
  const LONG = [
    { t: 47.5, p: [-320, 140, 330], q: [0, 20, 1000], f: 0.85 },
    { t: 50.0, p: [-460, 160, 380], q: [20, 20, 1000], f: 0.9 },
    { t: 52.5, p: [-700, 200, 260], q: [0, 40, 1000], f: 0.95 },
    { t: 55.5, p: [-950, 270, -150], q: [0, 60, 1200], f: 1.0 },
    { t: 58.5, p: [-650, 210, 500], q: () => clusterPos(58.5), f: 0.95 },
    { t: 61.5, p: [-420, 165, 980], q: () => clusterPos(61.5), f: 0.9 },
    { t: 63.6, p: [-540, 200, 1240], q: [480, 110, 1250], f: 0.9 },
    { t: 66.0, p: [-500, 220, 1380], q: [0, 60, 700], f: 0.9 },
    { t: 68.5, p: [-380, 230, 1200], q: [0, 60, 300], f: 0.95 },
    { t: 72.0, p: [-420, 200, 700], q: [0, 40, 200], f: 0.95 },
    { t: 75.5, p: [-560, 150, -150], q: [-100, 40, 300], f: 0.95 },
    { t: 78.5, p: [-570, 120, -640], q: [-240, 40, 200], f: 0.9 },
    { t: 80.0, p: [-520, 110, -760], q: [-260, 40, 100], f: 0.9 },
    { t: 83.5, p: [-460, 140, -100], q: [-140, 60, 500], f: 0.9 },
    { t: 87.0, p: [-380, 190, 480], q: [-40, 90, 700], f: 0.9 },
    { t: 90.0, p: [-200, 260, 620], q: [0, 150, 300], f: 0.85 },
    { t: 92.0, p: [-20, 240, 310], q: [0, 175, 255], f: 0.85 },
    { t: 93.0, p: [0, 205, 251], q: [0, 130, 262], f: 0.9 },
    { t: 93.6, p: [0, 176, 251], q: [0, 127, 290], f: 0.95 },
    { t: 94.0, p: [0, 152, 250], q: [0, 124, 320], f: 1.0 },
    { t: 95.5, p: [-20, 132, 256], q: [0, 116, 330], f: 1.15 },
    { t: 97.5, p: [-32, 118, 275], q: [0, 114, 420], f: 1.15 },
    { t: 99.5, p: [-34, 116, 310], q: [0, 116, 520], f: 1.1 },
    { t: 100.5, p: [-30, 116, 338], q: [5, 118, 600], f: 1.1 }
  ];
  const REACTOR = [
    { t: 20.5, p: [-82, -98, -282], q: [0, -60, -305], f: 1.15 },
    { t: 22.0, p: [-88, -70, -276], q: [0, -35, -305], f: 1.15 },
    { t: 23.5, p: [-86, -40, -292], q: [0, -10, -305], f: 1.15 },
    { t: 26.0, p: [-56, 10, -372], q: [0, 30, -305], f: 1.15 },
    { t: 28.5, p: [20, 55, -390], q: [0, 70, -305], f: 1.15 },
    { t: 30.0, p: [66, 100, -360], q: [0, 105, -305], f: 1.15 }
  ];
  const HANGAR = [
    { t: 30.0, p: [-330, -25, -70], q: [-165, -20, -10], f: 0.95 },
    { t: 32.5, p: [-230, -32, -30], q: [-100, -30, 20], f: 1.0 },
    { t: 35.0, p: [-150, -38, -20], q: [-60, -40, 90], f: 1.1 },
    { t: 37.5, p: [-100, -42, 40], q: [0, -48, 170], f: 1.15 },
    { t: 39.5, p: [-80, -45, 120], q: [10, -48, 230], f: 1.15 },
    { t: 40.5, p: [-75, -45, 160], q: [20, -45, 250], f: 1.15 }
  ];
  const CORRIDOR = [
    { t: 40.5, p: [105, -12, 66], q: [105, -8, 300], f: 1.2 },
    { t: 43.0, p: [112, -14, 150], q: [102, -8, 340], f: 1.2 },
    { t: 45.5, p: [98, -10, 250], q: [105, -6, 380], f: 1.15 },
    { t: 47.5, p: [105, -6, 330], q: [105, -5, 400], f: 1.1 }
  ];
  const SEGS = [
    { t0: 47.5, t1: 80, keys: LONG, off: 0, zone: 'ext' },
    { t0: 0, t1: 20.5, keys: LONG, off: 80, zone: 'ext' },
    { t0: 20.5, t1: 30, keys: REACTOR, off: 0, zone: 'reactor' },
    { t0: 30, t1: 40.5, keys: HANGAR, off: 0, zone: 'hangar' },
    { t0: 40.5, t1: 47.5, keys: CORRIDOR, off: 0, zone: 'corridor' }
  ];
  T.SEGS = SEGS;
  const camKeys = new Map();
  function resolveKeys(keys) {
    if (camKeys.has(keys)) return camKeys.get(keys);
    const k = keys.map(x => ({ t: x.t, v: [].concat(x.p, typeof x.q === 'function' ? x.q() : x.q, x.f) }));
    camKeys.set(keys, k);
    return k;
  }
  function camera(t) {
    let seg = SEGS[0];
    for (const s of SEGS) if (t >= s.t0 && t < s.t1) { seg = s; break; }
    const v = M.spline(resolveKeys(seg.keys), t + seg.off);
    return { pos: [v[0], v[1], v[2]], target: [v[3], v[4], v[5]], fov: v[6], zone: seg.zone };
  }
  T.camera = camera;

  // ================= 状态 =================
  function spreadAmt(t) { return M.sstep(42, 50, t) * (1 - M.sstep(61, 72, t)); }
  function enginePower(t) {
    // 0..1.6：开头延续上一轮加速余势，开火时收小，结尾增强
    if (t < 12) return M.lerp(1.45, 1.0, M.sstep(0, 12, t));
    if (t < 44) return 1.0;
    if (t < 63) return M.lerp(1.0, 0.72, M.sstep(44, 49, t));
    return M.lerp(0.72, 1.6, M.sstep(64, 78, t));
  }
  function shieldState(ship, t) {
    const ts = ship.shieldT0;
    if (t >= ts) return { on: true, dt: t - ts, k: Math.min(1, (t - ts) / 1.6) };
    return { on: true, dt: t + 80 - ts, k: 1 - M.sstep(0.3, 7.0, t) };
  }

  const tmpM = m4.create();
  let mPool = [], mIdx = 0;
  function getM() { if (mIdx >= mPool.length) mPool.push(m4.create()); return mPool[mIdx++]; }
  T.state = function (t) {
    mIdx = 0;
    const R = VS.R;
    const S = {
      draws: [], shields: [], fxCount: 0, fxData: W.fxData, time: t,
      lightPos: new Float32Array(96), lightCol: new Float32Array(72), numLights: 0,
      sunDir: v3.norm([-0.55, 0.42, 0.72]), sunCol: [1.8, 1.65, 1.45], skyCol: [0.07, 0.11, 0.20], gndCol: [0.04, 0.035, 0.035],
      fogCol: [0.012, 0.02, 0.04], fogK: 0.00003, exposure: 1.0
    };
    const cam = camera(t);
    S.cam = cam;
    const fx = S.fxData;
    let n = 0;
    function push(p0, p1, w, r, g, b, a, shape, seed, extra) {
      if (n >= R.fxMax) return;
      const o = n * 15;
      fx[o] = p0[0]; fx[o + 1] = p0[1]; fx[o + 2] = p0[2]; fx[o + 3] = p1[0]; fx[o + 4] = p1[1]; fx[o + 5] = p1[2];
      fx[o + 6] = r; fx[o + 7] = g; fx[o + 8] = b; fx[o + 9] = a; fx[o + 10] = w; fx[o + 11] = shape; fx[o + 12] = seed; fx[o + 13] = extra; fx[o + 14] = 0;
      n++;
    }
    const lights = [];
    function light(p, col, r) { lights.push({ p, c: col, r, d: v3.dist(p, cam.pos) }); }
    const pow = enginePower(t);
    const sp = spreadAmt(t);
    const zone = cam.zone;
    const interior = zone !== 'ext';
    const charge = M.sstep(EV.charge0, EV.beam0 - 0.1, t) * (1 - M.sstep(EV.beam1, EV.beam1 + 1.2, t));
    const chamber = 0.75 + 0.25 * Math.sin(t * 2.1) + 1.2 * M.sstep(45.5, 47.5, t);

    // ---------- 旗舰 ----------
    S.draws.push({ mesh: W.flag.mesh, m: W.flag.m, amb: interior ? ({ bridge: 5.0, reactor: 1.8, hangar: 1.15, corridor: 0.7 }[zone] || 2) : 1, engine: pow, charge: charge, chamber: chamber });
    W.flag.info.engines.forEach((e, i) => {
      const p = e.pos, len = e.r * 8.5 * pow;
      push(p, [p[0], p[1], p[2] - len], e.r * 1.5, 1.9, 0.85, 0.3, 1.0 * (0.6 + 0.4 * pow), 1, i * 0.37, 260 * pow);
      push(p, [p[0], p[1], p[2] - len * 0.55], e.r * 0.8, 2.4, 1.8, 1.0, 0.9 * pow, 1, i * 0.61 + 3, 420 * pow);
      push(p, p, e.r * 2.4, 1.6, 0.75, 0.25, 0.55 * pow, 0, i, 1.5);
    });
    if (!interior) {
      light([0, 0, -640], [2.4 * pow, 1.1 * pow, 0.35 * pow], 520);
      light([200, -10, -640], [1.6 * pow, 0.75 * pow, 0.25 * pow], 380);
      light([-200, -10, -640], [1.6 * pow, 0.75 * pow, 0.25 * pow], 380);
    }

    // ---------- 护卫舰 ----------
    const ciwsOn = t > EV.ciws0 - 0.2 && t < EV.fireEnd + 1;
    for (const s of W.ships) {
      const wob = [Math.sin(t * 0.21 + s.ph) * 7, Math.sin(t * 0.17 + s.ph * 2) * 6, Math.sin(t * 0.13 + s.ph * 3) * 9];
      const pos = [s.base[0] + s.spread[0] * sp + wob[0], s.base[1] + s.spread[1] * sp + wob[1], s.base[2] + s.spread[2] * sp + wob[2]];
      const rot = r3.euler(Math.sin(t * 0.19 + s.ph) * 0.025, Math.sin(t * 0.23 + s.ph * 1.7) * 0.014, Math.sin(t * 0.15 + s.ph * 2.3) * 0.03);
      m4.fromPR(s.m, pos, rot);
      s.pos = pos; s.rot = rot;
      S.draws.push({ mesh: s.mesh, m: s.m, amb: 1, engine: pow });
      s.info.engines.forEach((e, i) => {
        const p = m4.point(s.m, e.pos), len = e.r * 9 * pow;
        const dir = r3.apply(rot, [0, 0, -1]);
        push(p, v3.add(p, v3.scale(dir, len)), e.r * 1.5, 1.9, 0.85, 0.3, 0.9, 1, i * 0.37 + s.ph, 220 * pow);
        push(p, p, e.r * 2.2, 1.5, 0.7, 0.25, 0.5 * pow, 0, i, 1.5);
      });
      // 护盾
      const ss = shieldState(s, t);
      if (ss.k > 0.01) {
        S.shields.push({ mesh: s.shield.mesh, m: s.m, center: s.shield.center, halfLen: s.shield.halfLen, t: ss.dt, intensity: ss.k * 0.5, color: [0.25, 0.85, 1.15] });
      }
    }
    const fs = shieldState(W.flag, t);
    if (fs.k > 0.01) {
      S.shields.push({ mesh: W.flag.shield.mesh, m: W.flag.m, center: W.flag.center, halfLen: W.flag.halfLen, t: fs.dt, intensity: fs.k * 0.42, color: [0.25, 0.85, 1.15] });
      light([0, 60, 0], [0.25 * fs.k, 0.8 * fs.k, 1.0 * fs.k], 900);
    }

    // ---------- 脉冲炮台 ----------
    const cpos = clusterPos(t, false);
    for (const tu of W.turrets) {
      const dep = M.sstep(44.5 + tu.i * 0.06, 46.5 + tu.i * 0.06, t) * (1 - M.sstep(62, 66, t));
      const bob = Math.sin(t * 0.9 + tu.i) * 3;
      const p = [tu.base[0] + tu.out[0] * (20 + 30 * dep), tu.base[1] + tu.out[1] * (20 + 30 * dep) + bob, tu.base[2] + tu.out[2] * (20 + 30 * dep)];
      tu.pos = p;
      // 瞄准目标
      const rock = W.rocks[tu.target];
      const tp = [cpos[0] + rock.off[0], cpos[1] + rock.off[1], cpos[2] + rock.off[2]];
      const d = v3.norm(v3.sub(tp, p));
      tu.aim = d;
      const yaw = Math.atan2(d[0], d[2]), pitch = -Math.asin(M.clamp(d[1], -1, 1));
      const idle = v3.norm([tu.out[0] * 0.2, 0, 1]);
      const aimK = M.sstep(46.5, 48.5, t) * (1 - M.sstep(60.5, 63, t));
      const y2 = M.lerp(0, yaw, aimK), p2 = M.lerp(0, pitch, aimK);
      m4.fromPR(tu.m, p, r3.euler(y2, p2, 0));
      m4.fromPR(tu.mb, [p[0], p[1] + 8, p[2]], r3.euler(y2, p2, 0));
      S.draws.push({ mesh: W.turretBase, m: tu.m, amb: 1, engine: 1 });
      S.draws.push({ mesh: W.turretBarrel, m: tu.mb, amb: 1, engine: 1, charge: 0.3 + 0.7 * charge });
      // 发射：分组脉冲
      const nVol = 5;
      for (let v = 0; v < nVol; v++) {
        const tv = EV.pulse0 + tu.phase + v * 1.45;
        if (t < tv - 0.02 || t > tv + 0.6) continue;
        for (let k = 0; k < 4; k++) {
          const tb = tv + k * 0.1;
          const dt = t - tb;
          const mz = m4.point(tu.mb, [k % 2 ? 4 : -4, 0, 32]);
          const tgt = [tp[0] + Math.sin(tu.i * 3.1 + k * 1.7 + v) * rock.R * 0.45, tp[1] + Math.cos(tu.i * 2.3 + k * 2.1) * rock.R * 0.4, tp[2] - rock.R * 0.75];
          const dist = v3.dist(mz, tgt), spd = 1500;
          if (dt < 0) {
            // 蓄光
            if (dt > -0.25) push(mz, mz, 10 + 30 * (1 + dt / 0.25), 0.4, 1.6, 2.2, 0.8 * (1 + dt / 0.25), 0, tu.i, 1.2);
            continue;
          }
          const s = dt * spd / dist;
          if (s >= 1) {
            const it = dt - dist / spd;
            if (it < 0.35) {
              push(tgt, tgt, 30 + 120 * it, 0.5, 1.7, 2.3, 2.2 * (1 - it / 0.35), 0, k, 1.4);
              if (it < 0.05) light(tgt, [1.2, 3.0, 4.0], 320);
            }
            continue;
          }
          const hp = v3.lerp(mz, tgt, s), dir = v3.norm(v3.sub(tgt, mz));
          push(v3.add(hp, v3.scale(dir, -46)), hp, 7, 0.45, 1.6, 2.2, 2.4, 3, tu.i + k, 0);
          push(hp, hp, 16, 0.5, 1.7, 2.3, 1.6, 0, k, 1.3);
          if (dt < 0.06) { push(mz, mz, 34, 0.5, 1.7, 2.3, 1.8 * (1 - dt / 0.06), 0, tu.i, 1.2); }
        }
      }
    }

    // ---------- 近防炮 ----------
    if (ciwsOn) {
      for (const c of W.ciws) {
        const s = c.ship;
        const bp = m4.point(s.m, c.local);
        const rock = W.rocks[c.target];
        const tp = [cpos[0] + rock.off[0] + Math.sin(c.ph * 40) * rock.R * 0.3, cpos[1] + rock.off[1] + Math.cos(c.ph * 31) * rock.R * 0.3, cpos[2] + rock.off[2]];
        const d = v3.norm(v3.sub(tp, bp));
        const aimK = M.sstep(EV.ciws0 - 0.6, EV.ciws0 + 0.3, t);
        const yaw = Math.atan2(d[0], d[2]) * aimK, pitch = -Math.asin(M.clamp(d[1], -1, 1)) * aimK;
        const rot = r3.mul(s.rot, r3.euler(yaw, pitch, 0));
        m4.fromPR(c.m, bp, rot);
        S.draws.push({ mesh: W.ciwsMesh, m: c.m, amb: 1, engine: 1, noShadow: true });
        // 点射
        for (let cyc = 0; cyc < 4; cyc++) {
          const tb = EV.ciws0 + c.ph + cyc * 2.25;
          if (t < tb || t > tb + 1.0) continue;
          const k = Math.floor((t - tb) * 13);
          const tk = tb + k / 13;
          const dt = t - tk;
          const mz = m4.point(c.m, [0, 1, 19]);
          const tg2 = [tp[0] + Math.sin(k * 1.3 + c.ph * 9) * rock.R * 0.5, tp[1] + Math.cos(k * 2.1 + c.ph * 5) * rock.R * 0.5, tp[2] - rock.R * 0.4];
          const dist = v3.dist(mz, tg2), spd = 1700;
          if (dt < 0.05) push(mz, mz, 15, 2.4, 1.6, 0.6, 1.6 * (1 - dt / 0.05), 0, k, 1.3);
          const sN = dt * spd / dist;
          if (sN < 1) {
            const hp = v3.lerp(mz, tg2, sN), dir = v3.norm(v3.sub(tg2, mz));
            push(v3.add(hp, v3.scale(dir, -70)), hp, 2.0, 2.4, 1.3, 0.4, 0.9, 3, k, 0);
          } else {
            const it = dt - dist / spd;
            if (it < 0.12) push(tg2, tg2, 14 + 40 * it, 2.4, 1.5, 0.5, 1.5 * (1 - it / 0.12), 0, k, 1.3);
          }
        }
      }
    } else {
      for (const c of W.ciws) {
        const s = c.ship;
        m4.fromPR(c.m, m4.point(s.m, c.local), s.rot);
        S.draws.push({ mesh: W.ciwsMesh, m: c.m, amb: 1, engine: 1, noShadow: true });
      }
    }

    // ---------- 导弹 ----------
    for (const mi of W.missiles) {
      const dt = t - mi.t0;
      const s = mi.ship;
      if (dt < -0.05 || dt > mi.dur + 2.5) continue;
      const p0 = m4.point(s.m, mi.local);
      const rock = W.rocks[mi.target];
      const tgt = [cpos[0] + rock.off[0] + mi.ctrl[0] * 0.15, cpos[1] + rock.off[1] + mi.ctrl[1] * 0.1, cpos[2] + rock.off[2] - rock.R * 0.7];
      const ctrl = [M.lerp(p0[0], tgt[0], 0.45) + mi.ctrl[0], M.lerp(p0[1], tgt[1], 0.45) + mi.ctrl[1], M.lerp(p0[2], tgt[2], 0.3)];
      const pathAt = (tt) => {
        const u = M.clamp((tt - mi.t0) / mi.dur, 0, 1);
        const e = Math.pow(u, 1.7);
        const a = v3.lerp(p0, ctrl, e), b = v3.lerp(ctrl, tgt, e);
        return v3.lerp(a, b, e);
      };
      if (dt <= mi.dur) {
        const p = pathAt(t), p2 = pathAt(t + 0.05);
        const dir = v3.norm(v3.sub(p2, p));
        const yaw = Math.atan2(dir[0], dir[2]), pitch = -Math.asin(M.clamp(dir[1], -1, 1));
        m4.fromPR(mi.m, p, r3.euler(yaw, pitch, 0));
        S.draws.push({ mesh: W.missileMesh, m: mi.m, amb: 1, engine: 1.5, noShadow: true });
        const ign = M.sstep(0.15, 0.5, dt);
        push(v3.add(p, v3.scale(dir, -9)), v3.add(p, v3.scale(dir, -9 - 40 * ign)), 4, 2.6, 1.5, 0.5, 1.4 * ign, 1, mi.t0, 200);
        push(v3.add(p, v3.scale(dir, -9)), v3.add(p, v3.scale(dir, -9)), 12, 2.4, 1.4, 0.5, 1.2 * ign, 0, 1, 1.4);
        if (dt < 0.3) push(p0, p0, 30 * (1 - dt / 0.3) + 8, 2.4, 1.5, 0.6, 1.2, 0, 2, 1.3);
      }
      // 尾迹
      const N = 22;
      for (let k = 0; k < N; k++) {
        const age = 0.08 + k * 0.11;
        const tt = t - age;
        if (tt < mi.t0 + 0.3) break;
        const pp = pathAt(Math.min(tt, mi.t0 + mi.dur));
        const fade = Math.max(0, 1 - age / (N * 0.11));
        push(pp, pp, 5 + age * 9, 0.75, 0.62, 0.5, 0.16 * fade, 5, k * 0.13 + mi.t0, 0);
      }
      // 命中
      const it = dt - mi.dur;
      if (it >= 0 && it < 1.6) {
        const k = 1 - it / 1.6;
        push(tgt, tgt, 60 + 260 * (1 - k), 2.6, 1.5, 0.5, 2.6 * k * k, 0, 3, 1.3);
        push(tgt, tgt, 120 + 420 * (1 - k), 1.6, 0.8, 0.35, 0.9 * k, 5, 4, 0);
        if (it < 0.5) light(tgt, [4.5 * (1 - it / 0.5), 2.4 * (1 - it / 0.5), 0.8], 620);
      }
    }

    // ---------- 主炮光束 ----------
    const mz = W.flag.info.muzzle;
    const rock0 = W.rocks[0];
    const tgt0 = [cpos[0] + rock0.off[0], cpos[1] + rock0.off[1], cpos[2] + rock0.off[2] - rock0.R * 0.55];
    if (t > EV.charge0 && t < EV.beam1 + 1.5) {
      const ch = M.sstep(EV.charge0, EV.beam0 - 0.15, t);
      // 炮口聚光
      const ball = ch * (t < EV.beam0 ? 1 : Math.max(0, 1 - (t - EV.beam0) / 0.6));
      push(mz, mz, 20 + 90 * ball, 0.6, 1.8, 2.4, 1.6 * ball, 0, 1, 1.4);
      push(mz, mz, 60 + 160 * ball, 0.25, 0.9, 1.4, 0.5 * ball, 0, 2, 2.0);
      light(mz, [0.8 * ball, 2.6 * ball, 3.4 * ball], 420);
      if (t >= EV.beam0 && t < EV.beam1 + 0.9) {
        const ext = M.sstep(EV.beam0, EV.beam0 + 0.28, t);
        const off = M.sstep(EV.beam1, EV.beam1 + 0.7, t);
        const a = v3.lerp(mz, tgt0, off * 0.55);
        const b = v3.lerp(mz, tgt0, ext);
        const thick = (1 - off) * (0.85 + 0.15 * Math.sin(t * 31)) * M.sstep(EV.beam0, EV.beam0 + 0.15, t);
        if (ext > 0.02) {
          push(a, b, 22 * thick, 2.0, 3.8, 4.6, 3.4, 2, 1, 0);
          push(a, b, 55 * thick, 0.5, 1.8, 2.5, 1.5, 2, 2, 1);
          push(a, b, 150 * thick, 0.10, 0.45, 0.8, 0.5, 2, 3, 1);
          push(a, b, 300 * thick, 0.04, 0.16, 0.3, 0.16, 2, 4, 1);
          // 起射光环
          for (let k = 0; k < 3; k++) {
            const rt = (t - EV.beam0 - k * 0.55);
            if (rt > 0 && rt < 1.1) {
              const rp = v3.lerp(mz, tgt0, rt * 0.45);
              push(rp, v3.add(rp, v3.norm(v3.sub(tgt0, mz))), 26 + 90 * rt, 0.5, 1.7, 2.3, 1.3 * (1 - rt / 1.1), 7, k, 0);
            }
          }
          if (off < 0.2) {
            push(tgt0, tgt0, 90 + 40 * Math.sin(t * 40), 1.2, 3.0, 3.8, 2.4, 0, 5, 1.4);
            push(tgt0, tgt0, 260, 0.3, 1.1, 1.7, 0.8, 0, 6, 2.0);
            light(tgt0, [1.6, 4.2, 5.2], 700);
          }
        }
      }
    }

    // ---------- 陨石 ----------
    const renderCluster = (prev) => {
      const cp = clusterPos(t, prev);
      for (const rock of W.rocks) {
        for (const f of rock.frags) {
          const tau = (prev ? t + 80 : t) - f.t0;
          let p, rot;
          if (tau <= 0) {
            p = [cp[0] + rock.off[0] + f.center[0], cp[1] + rock.off[1] + f.center[1], cp[2] + rock.off[2] + f.center[2]];
            rot = null;
          } else {
            p = [cp[0] + rock.off[0] + f.center[0] + f.vel[0] * tau, cp[1] + rock.off[1] + f.center[1] + f.vel[1] * tau, cp[2] + rock.off[2] + f.center[2] + f.vel[2] * tau];
            rot = r3.axis(f.axis, f.spin * tau);
          }
          const m = f.m || (f.m = m4.create());
          m4.fromPR(m, p, rot || IDENT3);
          const glow = tau > 0 ? 1.8 * Math.exp(-tau * 0.55) : 0;
          S.draws.push({ mesh: f.mesh, m, amb: 1.25, glow: [1.0, 0.45, 0.12, glow] });
        }
      }
    };
    if (t < 30) renderCluster(true);
    if (t > 40) renderCluster(false);
    // 碎块
    for (const d of W.debris) {
      const tau = t - d.t0;
      if (tau < 0 || tau > d.life) continue;
      const cp = clusterPos(t, false);
      const k = 1 - Math.pow(1 - tau / d.life, 2);
      const p = [cp[0] + d.p[0] + d.vel[0] * tau, cp[1] + d.p[1] + d.vel[1] * tau, cp[2] + d.p[2] + d.vel[2] * tau];
      m4.fromPR(d.m, p, r3.axis(d.axis, d.spin * tau));
      S.draws.push({ mesh: d.mesh, m: d.m, amb: 1.25, noShadow: true, glow: [1.0, 0.45, 0.12, 1.2 * Math.exp(-tau * 0.8)] });
    }
    // 陨石带
    for (const f of W.field) {
      let z = (f.z0 - travel(t)) % D; if (z < 0) z += D;
      z -= 4200;
      if (z < -4200 || z > 6400) continue;
      const p = [f.x, f.y, z];
      m4.fromPR(f.m, p, r3.mul(f.rot, r3.axis([0.3, 1, 0.2], f.spin * t)));
      S.draws.push({ mesh: f.mesh, m: f.m, amb: 1.2 });
    }

    // ---------- 小艇 ----------
    for (const sh of W.shuttles) {
      let p, dir;
      if (sh.parked) { p = sh.pos; dir = [0, 0, 1]; }
      else {
        p = M.spline(sh.keys, t);
        const p2 = M.spline(sh.keys, Math.min(80, t + 0.15));
        const p1 = M.spline(sh.keys, Math.max(0, t - 0.15));
        dir = v3.norm(v3.sub(p2, p1));
        if (v3.len(v3.sub(p2, p1)) < 0.05) dir = [0, 0, 1];
      }
      const yaw = Math.atan2(dir[0], dir[2]), pitch = -Math.asin(M.clamp(dir[1], -1, 1));
      m4.fromPR(sh.m, p, r3.euler(yaw, pitch, 0));
      S.draws.push({ mesh: W.shuttleMesh, m: sh.m, amb: 1, engine: 1, noShadow: true });
      const back = v3.scale(dir, -1);
      for (const e of W.shuttleInfo.engines) {
        const ep = m4.point(sh.m, e.pos);
        push(ep, v3.add(ep, v3.scale(back, 16)), 2.2, 1.9, 0.9, 0.35, 0.9, 1, 0.3, 120);
      }
    }

    // ---------- 舰内装置 ----------
    // 反应堆环
    for (const r of W.rings) {
      m4.fromPR(r.m, [0, r.y, -305], r3.axis([0, 1, 0], r.sp * t));
      S.draws.push({ mesh: r.mesh, m: r.m, amb: 0.5, noShadow: true });
    }
    // 长廊夹持机械
    for (const c of W.clamps) {
      const mv = 1 + 2.5 * Math.sin(t * 0.8 + c.i * 0.7 + (c.s > 0 ? 1.5 : 0));
      const x = (c.s < 0 ? 83 : 127) - c.s * mv;
      m4.fromPR(c.m, [x, c.pos[1], c.pos[2]], c.s < 0 ? IDENT3 : ROT180);
      S.draws.push({ mesh: W.clampMesh, m: c.m, amb: 0.4, noShadow: true, chamber: chamber });
    }
    // 能量光块
    for (let s = -1; s <= 1; s += 2) for (const y of [-21, 7]) for (let b = 0; b < 3; b++) for (let k = 0; k < 3; k++) {
      const u = ((t / 14 + b / 3) % 1 + 1) % 1;
      const st = u * 6, fl = Math.floor(st), fr2 = st - fl;
      const zz = 72 + (fl + M.sstep(0.55, 1.0, fr2)) * 41 + k * 15;
      m4.fromPR(getM(), [(s < 0 ? 83 : 127) - s * 4, y, zz], IDENT3);
      S.draws.push({ mesh: W.blockMesh, m: mPool[mIdx - 1], amb: 0.4, noShadow: true, chamber: chamber });
    }
    // 舰桥全息
    if (t < 22 || t > 78) {
      const ang = t * 0.22;
      const rot = r3.axis([0, 1, 0], ang);
      for (const h of W.holo.list) {
        const p = r3.apply(rot, h.p);
        m4.fromPR(getM(), [p[0], 126 + p[1] + Math.sin(t * 1.3 + h.p[0]) * 0.4, 296 + p[2]], rot);
        S.draws.push({ mesh: h.mesh, m: mPool[mIdx - 1], amb: 0.2, noShadow: true });
        if (h.mesh !== W.holo.flag) {
          const tail = r3.apply(rot, [h.p[0], h.p[1], h.p[2] - 3]);
          push([p[0], 126 + p[1], 296 + p[2]], [tail[0], 126 + tail[1], 296 + tail[2]], 0.22, 0.3, 1.3, 1.7, 0.7, 3, 1, 0);
        }
      }
      push([0, 125, 296], [0, 125.2, 296], 13, 0.2, 0.8, 1.1, 0.22, 4, 2, 0);
      push([0, 127, 296], [0, 127.2, 296], 17, 0.2, 0.8, 1.1, 0.14, 4, 3, 0);
    }

    // ---------- 尘埃 ----------
    const box = 2600, cx = cam.pos[0], cy = cam.pos[1], cz = cam.pos[2], tr = travel(t);
    for (const d of W.dust) {
      let x = d[0] - cx, y = d[1] - cy, z = d[2] - tr - cz;
      x = ((x % box) + box) % box - box / 2; y = ((y % box) + box) % box - box / 2; z = ((z % box) + box) % box - box / 2;
      const dd = Math.hypot(x, y, z);
      if (dd > box * 0.5) continue;
      const fade = Math.min(1, (box * 0.5 - dd) / 400);
      const c = 0.10 + 0.25 * d[4];
      push([cx + x, cy + y, cz + z], [cx + x, cy + y, cz + z], d[3], c * 0.8, c * 0.95, c * 1.2, fade * 0.5, 0, d[4], 1);
    }

    S.fxCount = n;

    // ---------- 灯光 ----------
    if (interior) {
      lights.length = 0;
      const zl = W.flag.info.zoneLights[zone] || [];
      for (const l of zl) light(l.pos, l.col, l.r);
    } else {
      // 引擎与炮火对附近的照亮
      for (const s of W.ships) if (v3.dist(s.pos, cam.pos) < 1400) light([s.pos[0], s.pos[1], s.pos[2] - 120], [0.32 * pow, 0.15 * pow, 0.05 * pow], 160);
    }
    lights.sort((a, b) => (a.d - a.r) - (b.d - b.r));
    const nl = Math.min(24, lights.length);
    for (let i = 0; i < nl; i++) {
      const l = lights[i];
      S.lightPos[i * 4] = l.p[0]; S.lightPos[i * 4 + 1] = l.p[1]; S.lightPos[i * 4 + 2] = l.p[2]; S.lightPos[i * 4 + 3] = l.r;
      S.lightCol[i * 3] = l.c[0]; S.lightCol[i * 3 + 1] = l.c[1]; S.lightCol[i * 3 + 2] = l.c[2];
    }
    S.numLights = nl;

    // 阴影范围
    if (interior) { S.shadowFocus = cam.pos; S.shadowRadius = 620; S.fogK = 0.00012; S.fogCol = [0.01, 0.02, 0.035]; }
    else if (t >= 47.5 && t < 64) { S.shadowFocus = [0, 60, 500]; S.shadowRadius = 1700; }
    else { S.shadowFocus = [0, 40, 0]; S.shadowRadius = 1900; }
    return S;
  };
  const IDENT3 = r3.ident(), ROT180 = r3.axis([0, 1, 0], Math.PI);
})(window.VS);
