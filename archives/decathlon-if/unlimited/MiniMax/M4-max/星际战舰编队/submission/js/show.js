'use strict';
/* 全局时间线：编队航行、小艇、四种武器、陨石碎裂、护盾加速与镜头程序。
   所有状态都是全局时间 t 的纯函数（无随机、无累积），因此可按任意帧确定性重建。 */
SF.Show = function (A, G, renderer) {
  const F = A.fleet, I = A.interiors, K = A.rocks;
  const T = 80, TAU = Math.PI * 2;
  const rnd = mulberry32(20251202);
  const AMBER = [1.0, 0.50, 0.14], CYAN = [0.28, 0.80, 1.0], WHITE = [1.0, 0.95, 0.88], HOT = [1.0, 0.55, 0.22];

  /* ================= 环境位移（舰队参考系） ================= */
  const V0 = 55, V1 = 260, DRIFT = 45;
  const speed = (t) => (t < 6 ? V1 : t < 26 ? lerp(V1, V0, sstep(6, 26, t)) : t < 62 ? V0 : t < 74 ? lerp(V0, V1, sstep(62, 74, t)) : V1);
  const NS = T * 120 + 1, sTab = new Float32Array(NS);
  for (let i = 1; i < NS; i++) sTab[i] = sTab[i - 1] + speed((i - 0.5) / 120) / 120;
  const envS = (t) => { const f = clamp(t, 0, T) * 120, i = Math.min(NS - 2, f | 0); return lerp(sTab[i], sTab[i + 1], f - i); };
  const D = sTab[NS - 1], S40 = envS(40);

  /* ================= 陨石 ================= */
  const RK = {};
  for (const id in K.rocks) {
    const r = K.rocks[id];
    RK[id] = { id, def: r, axis: V3.norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), w: (rnd() - 0.5) * 0.045, ph: rnd() * TAU, frags: [] };
  }
  const BREAK = { A: 44.0, B: 47.4, C: 48.4, D: 49.4, E: 48.3, F: 49.3, G: 50.2, H: 51.0, I: 54.4, J: 55.3 };
  const HEATR = { A: 62, B: 50, C: 46, D: 40, E: 22, F: 20, G: 18, H: 16, I: 72, J: 62, L: 36, M: 30, N: 18 };
  const beamDirW = V3.norm(V3.sub([2100, 340, -200], [548, 0, 0]));
  for (const id in BREAK) {
    const r = RK[id], rk = r.def, imp = rk.impC, c = [0, 0, 0];
    r.tBreak = BREAK[id];
    const n = rk.frags.length;
    rk.frags.forEach((f, i) => {
      let dir = V3.norm(V3.sub(f.c, imp));
      const out = V3.norm(V3.sub(f.c, c));
      dir = V3.norm(V3.add(V3.mul(dir, 0.6), V3.mul(out, 0.4)));
      const sp = (10 + rnd() * 16) * Math.sqrt(110 / rk.size) * (i === 0 ? 0.45 : 1);
      const v = V3.mul(dir, sp);
      if (id === 'A') v[0] += 9;
      r.frags.push({ c: f.c, v, ax: V3.norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), w: (0.12 + rnd() * 0.3) * (rnd() < 0.5 ? -1 : 1) * Math.sqrt(110 / rk.size), mesh: G.rock[id].frags[i] });
    });
    r.firstHit = 1e9;
  }
  for (const id of ['L', 'M', 'N']) RK[id].firstHit = 1e9;
  K.sparse.forEach((sp) => { sp.axis = V3.norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]); sp.w = (rnd() - 0.5) * 0.05; sp.ph = rnd() * TAU; });
  const rockPos = (id, t, gen) => { const b = RK[id].def.pos, s = envS(t); return gen === 2 ? [b[0] + (D - s), b[1], b[2]] : [b[0] - (s - S40), b[1], b[2]]; };
  const rockRot = (id, t, gen) => { const r = RK[id]; return M4.rotAxis(r.axis, r.ph + r.w * (gen === 2 ? t - T : t)); };
  const rockPoint = (id, pl, t, gen) => V3.add(rockPos(id, t, gen), M4.dir(rockRot(id, t, gen), V3.sub(pl, RK[id].def.c)));
  const easeG = (tau) => tau - 1.5 * (1 - Math.exp(-tau / 1.5));
  const fragModel = (id, f, t) => {
    const r = RK[id], tau = t - r.tBreak, g = easeG(tau);
    let m = M4.mul(M4.trans(rockPos(id, t, 1)), rockRot(id, t, 1));
    m = M4.mul(m, M4.trans([f.c[0] + f.v[0] * g - DRIFT * g, f.c[1] + f.v[1] * g, f.c[2] + f.v[2] * g]));
    m = M4.mul(m, M4.rotAxis(f.ax, f.w * g));
    return M4.mul(m, M4.trans(V3.mul(f.c, -1)));
  };
  const fragPos = (id, f, t) => M4.xform(fragModel(id, f, t), f.c);
  const surfacePoint = (id, dirLocal) => {
    const rk = RK[id].def, V = rk.V, c = rk.c, d = V3.norm(dirLocal);
    for (let t = 0; t < rk.S; t += 0.5) { const x = Math.floor(c[0] + d[0] * t), y = Math.floor(c[1] + d[1] * t), z = Math.floor(c[2] + d[2] * t); if (V.get(x, y, z)) return [c[0] + d[0] * t, c[1] + d[1] * t, c[2] + d[2] * t]; }
    return c.slice();
  };
  const PULSE_PTS = {};
  for (const id of ['B', 'C', 'D']) {
    const rk = RK[id].def, c = rk.c, n = V3.norm(V3.sub(rk.impact, c));
    const t1 = V3.norm(V3.cross(n, [0.3, 1, 0.2])), t2 = V3.cross(n, t1);
    PULSE_PTS[id] = [];
    for (let k = 0; k < 5; k++) PULSE_PTS[id].push(surfacePoint(id, V3.add(n, V3.add(V3.mul(t1, (k - 2) * 0.17), V3.mul(t2, (k % 2 ? 0.12 : -0.1))))));
  }
  for (const id of ['E', 'F', 'G', 'H']) { const rk = RK[id].def; PULSE_PTS[id] = [surfacePoint(id, V3.sub(rk.impact, rk.c))]; }

  /* ================= 舰队 ================= */
  const ships = [];
  const GUARDS = [[-620, -30, 300], [-330, 60, 330], [-40, -70, 320], [250, 40, 340], [-640, 40, -300], [-340, -50, -330], [-50, 70, -320], [240, -40, -340], [-900, 120, 120], [-950, -90, -140], [-1150, 10, 40], [-780, -140, -40], [-200, 230, 20], [-520, -210, -60]];
  const VANGUARDS = [[950, -30, -170], [1080, -20, 280], [1250, -80, -20], [1350, -60, 300], [1400, 110, -300], [1650, -60, -60], [1850, 60, -150], [1250, 150, -520], [500, -90, 520], [520, 110, -540], [80, -130, 600], [60, 140, -600], [-350, -120, 620], [-380, 130, -640], [-800, 0, 560], [-820, 30, -560], [-1300, -60, 250], [-1350, 80, -280]];
  const addShip = (type, i, p) => {
    const ph = rnd() * TAU, sz = Math.sign(p[2]) || (i % 2 ? 1 : -1);
    const spread = rnd() < 0.75 ? 1 : 0.25;
    ships.push({
      type, i, x: p[0], y: p[1], z: p[2], ph, dx: 5 + rnd() * 5, dy: 3 + rnd() * 4, dz: 5 + rnd() * 5,
      spr: [0, Math.sign(p[1]) * Math.min(Math.abs(p[1]), 90) * 0.5 * spread, sz * (Math.abs(p[2]) < 120 ? 150 : 60 + rnd() * 60) * spread],
      sprYaw: -sz * 0.05 * spread, surge: 50 + rnd() * 70, delay: clamp((1900 - p[0]) / 3300, 0, 1) * 3.0,
    });
  };
  GUARDS.forEach((p, i) => addShip('guard', i, p));
  VANGUARDS.forEach((p, i) => addShip('vanguard', i, p));
  const GUARD_IDX = ships.map((s, i) => (s.type === 'guard' ? i : -1)).filter((i) => i >= 0);
  const VANG_IDX = ships.map((s, i) => (s.type === 'vanguard' ? i : -1)).filter((i) => i >= 0);
  const accel = (t) => (t < 30 ? 1 - sstep(2, 30, t) : sstep(64, 74, t));
  const shipState = (s, t) => {
    const a = TAU * t / T;
    const p = [s.x + s.dx * Math.sin(a * 6 + s.ph), s.y + s.dy * Math.sin(a * 5 + s.ph * 1.7), s.z + s.dz * Math.sin(a * 7 + s.ph * 2.3)];
    const k = sstep(34, 40.5, t) * (1 - sstep(55, 64, t));
    p[0] += s.spr[0] * k; p[1] += s.spr[1] * k; p[2] += s.spr[2] * k;
    const g = t < 30 ? 1 - sstep(2, 30, t) : sstep(62 + s.delay, 74 + s.delay * 0.5, t);
    p[0] += s.surge * g;
    const atk = sstep(36, 41, t) * (1 - sstep(54, 62, t));
    const th = 0.42 + 0.58 * accel(t - s.delay * 0.5) + 0.06 * Math.sin(a * 9 + s.ph * 3) + 0.08 * atk;
    return { p, yaw: 0.022 * Math.sin(a * 4 + s.ph) + k * s.sprYaw, pitch: 0.012 * Math.sin(a * 3 + s.ph * 1.3), roll: 0.02 * Math.sin(a * 5 + s.ph * 0.7), th, g };
  };
  const flagState = (t) => {
    const a = TAU * t / T;
    const th = 0.42 + 0.58 * accel(t) + 0.06 * Math.sin(a * 9) + 0.08 * sstep(36, 41, t) * (1 - sstep(54, 62, t));
    return { p: [2 * Math.sin(a * 3), 1.5 * Math.sin(a * 5 + 1), 2 * Math.sin(a * 4 + 2)], yaw: 0.004 * Math.sin(a * 3), pitch: 0.003 * Math.sin(a * 5), roll: 0.004 * Math.sin(a * 4), th, g: t < 30 ? 1 - sstep(2, 30, t) : sstep(62, 74, t) };
  };
  const shipModel = (s, t) => { const st = s.type === 'flag' ? flagState(t) : shipState(s, t); return M4.trs(st.p, st.yaw, st.pitch, st.roll); };
  const shipMat = (s, t) => (s.type === 'flag' ? flagState(t) : shipState(s, t));

  /* ================= 小艇 ================= */
  const Z0 = [0, 0, 0];
  const hw = (l) => [l[0] - 140, l[1] - 22, l[2] + 44];
  const SH = [
    { name: 'H1', rest: 0, keys: [[0, [-110, -11, 36], Z0], [18.5, [-110, -11, 36], Z0], [19.6, [-100, -8, 70]], [20.8, [-60, -6, 89]], [22.5, [0, -6, 89]], [24.0, [50, -4, 100]], [25.2, [80, 2, 140]], [26.3, [95, 6, 172]], [28, [150, 20, 230]], [31, [350, 40, 270]], [34, [600, 70, 230]], [37, [760, 100, 120]], [40, [820, 130, 20]], [43, [780, 150, -120]], [46, [650, 140, -200]], [50, [500, 110, -230]], [54, [420, 150, -160]], [57, [400, 190, 0]], [60, [380, 120, 200]], [63, [300, 60, 250]], [66, [180, 20, 230]], [68, [110, 8, 190]], [69.2, [90, 4, 150]], [70.5, [60, -2, 110]], [72, [-40, -6, 89]], [73.2, [-95, -9, 70]], [74, [-110, -11, 36], Z0], [80, [-110, -11, 36], Z0]] },
    { name: 'H3', rest: Math.PI, keys: [[0, [150, 16, 250]], [19, [150, 16, 250]], [19.8, [110, 12, 200]], [20.5, [75, 10, 165]], [21.2, [30, 10, 135]], [22.0, [-20, 8, 138]], [23.0, [-60, 6, 144]], [23.8, [-68, 6, 144], Z0], [58, [-68, 6, 144], Z0], [59.2, [-30, 8, 138]], [60.5, [40, 12, 150]], [61.5, [80, 14, 172]], [63, [150, 30, 250]], [66, [330, 60, 330]], [70, [480, 80, 400]], [74, [420, 60, 400]], [77, [280, 40, 340]], [80, [150, 16, 250]]] },
    { name: 'H7', rest: 0, keys: [[0, [58, -11, 36], Z0], [2.5, [58, -11, 36], Z0], [3.6, [70, -8, 70]], [5, [110, -4, 110]], [6.4, [120, 0, 140]], [7.4, [125, 4, 166]], [8.6, [150, 16, 220]], [10, [260, 30, 250]], [12, [480, 50, 230]], [14, [700, 80, 180]], [16, [900, 100, 100]], [20, [1100, 110, -50]], [26, [1200, 120, -200]], [36, [1000, 100, -150]], [40, [900, 150, 60]], [44, [700, 130, 180]], [48, [480, 90, 240]], [52, [260, 30, 230]], [53.5, [170, 12, 190]], [54.5, [135, 6, 160]], [55.5, [120, 0, 120]], [56.5, [90, -8, 70]], [58, [58, -11, 36], Z0], [80, [58, -11, 36], Z0]] },
    { name: 'H2', rest: 0, keys: [[0, [-300, 70, 240]], [10, [200, 80, 255]], [20, [520, 100, 225]], [30, [300, 95, 245]], [40, [-100, 85, 255]], [50, [-360, 75, 245]], [60, [-520, 65, 240]], [70, [-460, 68, 245]], [80, [-300, 70, 240]]] },
    { name: 'H6', rest: 0, keys: [[0, [100, 235, 120]], [16, [520, 240, 110]], [32, [350, 235, 130]], [48, [-50, 230, 120]], [64, [-420, 225, 110]], [80, [100, 235, 120]]] },
    { name: 'H4', rest: 0, keys: [[0, hw(I.hangar.alcoves[2]), Z0], [80, hw(I.hangar.alcoves[2]), Z0]] },
    { name: 'H5', rest: 0, keys: [[0, hw(I.hangar.alcoves[6]), Z0], [80, hw(I.hangar.alcoves[6]), Z0]] },
    { name: 'H8', rest: Math.PI, keys: [[0, hw(I.hangar.cradles[0]), Z0], [80, hw(I.hangar.cradles[0]), Z0]] },
  ];
  SH.forEach((s) => { s.track = new Track(s.keys.map((k) => ({ t: k[0], v: k[1], m: k[2] })), { periodic: T }); });
  const shuttleState = (s, t) => {
    const p = s.track.eval(t), p0 = s.track.eval(t - 0.08), p1 = s.track.eval(t + 0.08);
    const v = V3.mul(V3.sub(p1, p0), 1 / 0.16), sp = V3.len(v);
    const vyaw = Math.atan2(-v[2], v[0]), vpitch = Math.atan2(v[1], Math.hypot(v[0], v[2]) + 1e-6);
    const k = sstep(0.6, 4, sp);
    let dy = vyaw - s.rest; while (dy > Math.PI) dy -= TAU; while (dy < -Math.PI) dy += TAU;
    return { p, yaw: s.rest + dy * k, pitch: vpitch * k, th: 0.3 + 0.7 * k * (0.6 + 0.4 * sstep(4, 30, sp)), sp };
  };

  /* ================= 悬浮炮台 ================= */
  const FLOAT = [[400, 62, 128], [400, 62, -128], [470, -34, 118], [470, -34, -118], [360, 112, 142], [360, 112, -142]];
  const floatPos = (i, t) => [FLOAT[i][0], FLOAT[i][1] + 2.5 * Math.sin(TAU * 3 * t / T + i * 1.7), FLOAT[i][2] + 2 * Math.sin(TAU * 2 * t / T + i)];
  const PT = [];
  F.flag.turrets.forEach((p, i) => PT.push({ p: p.slice(), fl: -1, i }));
  FLOAT.forEach((p, i) => PT.push({ p: p.slice(), fl: i, i }));
  const pulseTurretPos = (tu, t) => (tu.fl < 0 ? M4.xform(shipModel({ type: 'flag' }, t), tu.p) : M4.xform(M4.trs(floatPos(tu.fl, t), 0, 0, 0), F.turret.muzzle));
  const pulseTurretAim = (tu, t) => {
    if (tu.fl < 0) return [0, 0];
    const k = sstep(41.0, 42.0, t) * (1 - sstep(49.5, 51, t));
    const tp = rockPoint(['B', 'C', 'D'][tu.i % 3], RK[['B', 'C', 'D'][tu.i % 3]].def.impact, t, 1);
    const d = V3.sub(tp, floatPos(tu.fl, t));
    return [Math.atan2(-d[2], d[0]) * k, Math.atan2(d[1], Math.hypot(d[0], d[2])) * k];
  };

  /* ================= 事件表 ================= */
  const EV = { pulses: [], ciws: [], missiles: [], chips: [], flashes: [] };
  const addChip = (t0, rock, pl, v, big) => {
    if (EV.chips.length > 520) return;
    const ci = Math.floor(rnd() * G.chips.length), ch = K.chips[ci];
    EV.chips.push({ t0, rock, pl, v, ax: V3.norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), w: (1 + rnd() * 4) * (rnd() < 0.5 ? -1 : 1), ci, c: ch.c, sc: big ? 1 + rnd() * 1.2 : 0.6 + rnd() * 0.6 });
  };
  const addFlash = (t, rock, pl, size, kind) => EV.flashes.push({ t, rock, pl, size, kind });
  // 目标点：岩体未碎裂时取岩面点，碎裂后取最近碎块
  const targetAt = (rock, pl, tArr) => {
    const r = RK[rock];
    if (r.tBreak === undefined || tArr < r.tBreak) return rockPoint(rock, pl, tArr, 1);
    const base = rockPoint(rock, pl, r.tBreak, 1);
    let best = 1e9, bp = base;
    for (const f of r.frags) { const q = fragPos(rock, f, tArr); const d = V3.dist(q, base); if (d < best) { best = d; bp = q; } }
    return bp;
  };
  // ---- 脉冲炮台 ----
  PT.forEach((tu, ti) => {
    const rock = ['B', 'C', 'D'][ti % 3], grp = (ti / 2) | 0;
    for (let b = 0; b < 3; b++) for (let k = 0; k < 5; k++) {
      const t0 = 42.2 + grp * 0.2 + (ti % 2) * 0.045 + b * 1.6 + k * 0.085;
      const p0 = pulseTurretPos(tu, t0), pl = PULSE_PTS[rock][k];
      let tArr = t0 + 1.5;
      for (let it = 0; it < 4; it++) tArr = t0 + V3.dist(p0, targetAt(rock, pl, tArr)) / 1100;
      const p1 = targetAt(rock, pl, tArr);
      EV.pulses.push({ t0, tArr, p0, p1, rock, pl, tu });
      if (tArr < RK[rock].firstHit) RK[rock].firstHit = tArr;
      addFlash(tArr, rock, pl, 16, 'pulse');
      if (k % 2 === 0 && b !== 1) { const dir = V3.norm(V3.sub(p0, p1)); for (let q = 0; q < 2; q++) addChip(tArr, rock, pl, V3.add(V3.mul(dir, 14 + rnd() * 26), [(rnd() - 0.5) * 40, (rnd() - 0.5) * 40, (rnd() - 0.5) * 40]), false); }
    }
  });
  // ---- 近防炮 ----
  const CIWS_SHIPS = [GUARD_IDX[0], GUARD_IDX[1], GUARD_IDX[2], GUARD_IDX[3], GUARD_IDX[5], GUARD_IDX[6], GUARD_IDX[7]];
  CIWS_SHIPS.forEach((si, n) => {
    const s = ships[si];
    F.guard.guns.forEach((g, gi) => {
      const tStart = 44.6 + n * 0.13 + gi * 0.31;
      for (let t = tStart; t < 52.2; t += 0.07) {
        const cyc = (t - tStart) % 1.9; if (cyc > 1.4) continue;
        const m = shipModel(s, t), p0 = M4.xform(m, g);
        const h = rnd();
        let rock, pl;
        if (t < 48.3) { rock = h < 0.7 ? 'E' : 'F'; } else if (t < 49.3) { rock = h < 0.45 ? 'F' : (h < 0.8 ? 'G' : 'E'); } else if (t < 50.2) { rock = h < 0.45 ? 'G' : (h < 0.75 ? 'H' : 'F'); } else { rock = h < 0.5 ? 'H' : 'G'; }
        pl = PULSE_PTS[rock][0];
        let tArr = t + 1.0;
        for (let it = 0; it < 3; it++) tArr = t + V3.dist(p0, targetAt(rock, pl, tArr)) / 900;
        const tp = targetAt(rock, pl, tArr), dist = V3.dist(p0, tp), spread = 4 + dist * 0.012;
        const p1 = [tp[0] + (rnd() - 0.5) * 2 * spread, tp[1] + (rnd() - 0.5) * 2 * spread, tp[2] + (rnd() - 0.5) * 2 * spread];
        EV.ciws.push({ t0: t, tArr, p0, p1, rock, pl, barrel: Math.floor(rnd() * 3) });
        if (tArr < RK[rock].firstHit) RK[rock].firstHit = tArr;
        if (EV.ciws.length % 3 === 0) addFlash(tArr, rock, pl, 6, 'ciws');
        if (EV.ciws.length % 9 === 0) { const dir = V3.norm(V3.sub(p0, p1)); addChip(tArr, rock, pl, V3.add(V3.mul(dir, 20 + rnd() * 30), [(rnd() - 0.5) * 50, (rnd() - 0.5) * 50, (rnd() - 0.5) * 50]), false); }
      }
    });
  });
  // ---- 导弹 ----
  const MSL = [[VANG_IDX[4], 50.8, ['I', 'J', 'I', 'J', 'I', 'J']], [VANG_IDX[1], 51.25, ['J', 'I', 'J', 'I', 'J', 'I']], [VANG_IDX[7], 51.7, ['L', 'M', 'N', 'L', 'M', 'N']]];
  MSL.forEach(([si, tb, tg]) => {
    const s = ships[si];
    for (let k = 0; k < 6; k++) {
      const t0 = tb + k * 0.3, m = shipModel(s, t0);
      const side = k % 2 ? 1 : -1, row = (k >> 1) % 2, slot = (k * 3 + si) % 7;
      const sl = F.vanguard.slots[slot * 2 + row];
      const P0 = M4.xform(m, [sl[0], sl[1], side * Math.abs(sl[2])]);
      const n = V3.norm(M4.dir(m, [0, 0, side]));
      const rock = tg[k], rk = RK[rock].def;
      const pl = surfacePoint(rock, V3.add(V3.sub(rk.impact, rk.c), [(rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3]));
      const tf = 2.5 + rnd() * 0.7, tHit = t0 + tf, P2 = targetAt(rock, pl, tHit);
      const P1 = V3.mad(P0, n, 42 * 0.16 * tf), dist = V3.dist(P1, P2);
      const C = V3.add(P1, [n[0] * dist * 0.3 + (rnd() - 0.5) * 60, dist * 0.55, n[2] * dist * 0.3 + (rnd() - 0.5) * 60]);
      EV.missiles.push({ t0, tIgn: t0 + 0.16 * tf, tHit, P0, P1, C, P2, n, rock, pl, tf });
      if (tHit < RK[rock].firstHit) RK[rock].firstHit = tHit;
      addFlash(tHit, rock, pl, 62, 'missile');
      const dir = V3.norm(V3.sub(P0, P2));
      for (let q = 0; q < 4; q++) addChip(tHit, rock, pl, V3.add(V3.mul(dir, 18 + rnd() * 30), [(rnd() - 0.5) * 60, (rnd() - 0.5) * 60, (rnd() - 0.5) * 60]), true);
    }
  });
  RK.A.firstHit = 41.2;
  for (const id in RK) if (RK[id].firstHit > 1e8) RK[id].firstHit = 1e9;
  EV.pulses.sort((a, b) => a.t0 - b.t0); EV.ciws.sort((a, b) => a.t0 - b.t0);
  const missilePos = (e, t) => {
    if (t < e.tIgn) return V3.mad(e.P0, e.n, 42 * (t - e.t0));
    const u = Math.pow(clamp((t - e.tIgn) / (e.tHit - e.tIgn), 0, 1), 1.6);
    return V3.lerp(V3.lerp(e.P1, e.C, u), V3.lerp(e.C, e.P2, u), u);
  };

  /* ================= 镜头 ================= */
  const KF = (t, p, q, fov) => ({ t, v: [p[0], p[1], p[2], q[0], q[1], q[2], fov] });
  const trackA = new Track([
    KF(61, [640, 150, 300], [380, 40, 0], 50), KF(64.5, [520, 200, 440], [200, 40, 0], 52), KF(68, [-100, 300, 760], [-150, 40, 0], 55),
    KF(72, [-800, 300, 720], [-150, 30, 0], 55), KF(76, [-1100, 245, 560], [-250, 30, 0], 54), KF(80, [-980, 170, 380], [-280, 15, 0], 52),
    KF(82.5, [-880, 90, 380], [-420, -5, 150], 50), KF(84.5, [-690, 30, 368], [-330, -15, 200], 50), KF(87, [-430, 40, 300], [-50, 10, 120], 50),
    KF(89, [60, 60, 290], [330, 30, 40], 50), KF(90.5, [430, 85, 260], [700, 60, -60], 50), KF(91.7, [640, 100, 170], [520, 30, 0], 50),
    KF(92.8, [700, 112, 40], [400, 80, 0], 50), KF(93.5, [520, 108, 8], [300, 100, 0], 52), KF(94.3, [300, 102, 0], [180, 92, 0], 56),
    KF(95.5, [275, 98, 12], [215, 88, -6], 58), KF(97, [250, 99, 31], [243, 92, 0], 58), KF(98.5, [222, 102, 26], [255, 94, -4], 58), KF(100, [203, 106, 6], [275, 98, 0], 58),
  ]);
  const trackHangar = new Track([
    KF(20, [172, 20, 290], [120, 10, 230], 52), KF(21.3, [118, 14, 205], [60, 8, 160], 54), KF(22.3, [70, 10, 150], [-60, 6, 110], 56),
    KF(23.5, [20, 12, 120], [-140, 4, 99], 58), KF(25, [-30, 14, 102], [-140, 6, 99], 58), KF(27, [-80, 16, 99], [-140, 8, 99], 56),
  ]);
  const trackReactor = new Track([
    KF(27, [-222, -96, 58], [-280, -70, 0], 58), KF(29, [-224, -45, 56], [-280, -30, 0], 58), KF(31, [-228, 15, 52], [-280, 22, 0], 58), KF(33.5, [-216, 88, 64], [-280, 8, -10], 60),
  ]);
  const trackCorridor = new Track([
    KF(33.5, [-116, 0, -99], [60, 4, -99], 58), KF(35.5, [-20, 2, -99], [150, 6, -99], 58), KF(37.5, [80, 4, -99], [200, 8, -99], 56), KF(39.5, [140, 6, -99], [206, 8, -99], 52),
  ]);
  const trackC1 = new Track([
    KF(39.5, [345, 105, 60], [900, 60, -100], 54), KF(41.0, [380, 96, 62], [950, 70, -110], 54), KF(42.2, [800, 120, -40], [1900, 330, -190], 54),
    KF(43.6, [1380, 250, -60], [1950, 345, -200], 52), KF(44.8, [1520, 300, 20], [1880, 345, -200], 52), KF(46.5, [1600, 380, 80], [1760, 340, -210], 52),
  ]);
  const trackC2 = new Track([
    KF(46.5, [140, -20, -390], [700, 90, -330], 52), KF(48.0, [200, -5, -385], [800, 130, -335], 52), KF(49.3, [760, 150, -390], [1300, 240, -340], 52), KF(50.5, [820, 170, -420], [1050, 220, -350], 52),
  ]);
  const trackC3 = new Track([
    KF(50.5, [1230, 70, -160], [1400, 150, -320], 54), KF(52.0, [1260, 90, -190], [1480, 260, -380], 54), KF(53.5, [1300, 130, -220], [1560, 360, -400], 54), KF(55.5, [1340, 170, -240], [1500, 380, -420], 54),
  ]);
  const trackC4 = new Track([
    KF(55.5, [900, 520, 700], [700, 120, -100], 52), KF(58, [840, 545, 800], [500, 110, -100], 52), KF(61, [760, 560, 900], [300, 100, -100], 52),
  ]);
  const shots = [
    { t0: 61, t1: 100, track: trackA, wrap: true },
    { t0: 20, t1: 27, track: trackHangar }, { t0: 27, t1: 33.5, track: trackReactor }, { t0: 33.5, t1: 39.5, track: trackCorridor },
    { t0: 39.5, t1: 46.5, track: trackC1 }, { t0: 46.5, t1: 50.5, track: trackC2 }, { t0: 50.5, t1: 55.5, track: trackC3 }, { t0: 55.5, t1: 61, track: trackC4 },
  ];
  const ZONES = [
    ['bridge', [179, 75, -66], [311, 137, 66]], ['hangar', [-141, -23, 24], [231, 39, 155]],
    ['reactor', [-371, -122, -122], [-189, 122, 122]], ['corridor', [-131, -23, -155], [221, 39, -43]],
  ];
  const zoneOf = (p) => { for (const z of ZONES) if (p[0] > z[1][0] && p[0] < z[2][0] && p[1] > z[1][1] && p[1] < z[2][1] && p[2] > z[1][2] && p[2] < z[2][2]) return z[0]; return null; };
  function camRaw(t) {
    let sh = shots[0];
    for (const s of shots) if (t >= s.t0 && t < s.t1) { sh = s; break; }
    const tt = sh.wrap && t < sh.t0 ? t + T : t;
    const v = sh.track.eval(tt);
    const v0 = sh.track.eval(clamp(tt - 0.3, sh.t0, sh.t1)), v1 = sh.track.eval(clamp(tt + 0.3, sh.t0, sh.t1));
    let dh = Math.atan2(v1[5] - v1[2], v1[3] - v1[0]) - Math.atan2(v0[5] - v0[2], v0[3] - v0[0]);
    while (dh > Math.PI) dh -= TAU; while (dh < -Math.PI) dh += TAU;
    return { pos: [v[0], v[1], v[2]], tgt: [v[3], v[4], v[5]], fov: v[6], roll: clamp(-dh * 0.3, -0.12, 0.12), shot: sh };
  }
  function camera(t, aspect) {
    const c = camRaw(t), zone = zoneOf(c.pos);
    const fwd = V3.norm(V3.sub(c.tgt, c.pos));
    let right = V3.norm(V3.cross(fwd, [0, 1, 0]));
    const up0 = V3.cross(right, fwd);
    const up = V3.add(V3.mul(up0, Math.cos(c.roll)), V3.mul(right, Math.sin(c.roll)));
    right = V3.norm(V3.cross(fwd, up));
    const near = zone ? 0.6 : 1.5, far = 60000;
    const view = M4.lookAt(c.pos, c.tgt, up), proj = M4.persp(c.fov * Math.PI / 180, aspect, near, far);
    const vp = M4.mul(proj, view);
    return { pos: c.pos, tgt: c.tgt, fwd, right, up, view, proj, vp, invVP: M4.invert(vp), near, far, zone, fov: c.fov };
  }

  /* ================= 光效缓冲 ================= */
  const FXCAP = renderer.FXCAP, fxA = new Float32Array(FXCAP * 16), fxS = new Float32Array(FXCAP * 16);
  let nA = 0, nS = 0;
  const A_ = (px, py, pz, type, ax, ay, az, seed, sx, sy, life, extra, r, g, b, a) => {
    if (nA >= FXCAP) return; const o = nA * 16;
    fxA[o] = px; fxA[o + 1] = py; fxA[o + 2] = pz; fxA[o + 3] = type; fxA[o + 4] = ax; fxA[o + 5] = ay; fxA[o + 6] = az; fxA[o + 7] = seed;
    fxA[o + 8] = sx; fxA[o + 9] = sy; fxA[o + 10] = life; fxA[o + 11] = extra; fxA[o + 12] = r; fxA[o + 13] = g; fxA[o + 14] = b; fxA[o + 15] = a; nA++;
  };
  const S_ = (px, py, pz, type, ax, ay, az, seed, sx, sy, life, extra, r, g, b, a) => {
    if (nS >= FXCAP) return; const o = nS * 16;
    fxS[o] = px; fxS[o + 1] = py; fxS[o + 2] = pz; fxS[o + 3] = type; fxS[o + 4] = ax; fxS[o + 5] = ay; fxS[o + 6] = az; fxS[o + 7] = seed;
    fxS[o + 8] = sx; fxS[o + 9] = sy; fxS[o + 10] = life; fxS[o + 11] = extra; fxS[o + 12] = r; fxS[o + 13] = g; fxS[o + 14] = b; fxS[o + 15] = a; nS++;
  };
  const glow = (p, size, c, k) => A_(p[0], p[1], p[2], 0, 0, 0, 0, 0, size, size, 0, 0, c[0] * k, c[1] * k, c[2] * k, 0);
  const flare = (p, size, c, k) => A_(p[0], p[1], p[2], 7, 0, 0, 0, 0, size, size, 0, 0, c[0] * k, c[1] * k, c[2] * k, 0);
  const dot = (p, size, c, k) => A_(p[0], p[1], p[2], 9, 0, 0, 0, 0, size, size, 0, 0, c[0] * k, c[1] * k, c[2] * k, 0);
  const streak = (p, ax, w, c, k) => A_(p[0], p[1], p[2], 1, ax[0], ax[1], ax[2], 0, w, 0, 0, 0, c[0] * k, c[1] * k, c[2] * k, 0);
  const ringB = (p, size, c, k, life) => A_(p[0], p[1], p[2], 4, 0, 0, 0, 0, size, size, life, 0, c[0] * k, c[1] * k, c[2] * k, 0);
  const ringO = (p, n, size, c, k, life) => A_(p[0], p[1], p[2], 5, n[0], n[1], n[2], 0, size, size, life, 0, c[0] * k, c[1] * k, c[2] * k, 0);
  const smoke = (p, size, c, k, a, seed) => S_(p[0], p[1], p[2], 6, 0, 0, 0, seed, size, size, 0, 0, c[0] * k, c[1] * k, c[2] * k, a);
  const trail = (p0, p1, w, c, k, a, seed) => { const m = V3.lerp(p0, p1, 0.5), h = V3.mul(V3.sub(p1, p0), 0.5); if (a > 0) S_(m[0], m[1], m[2], 8, h[0], h[1], h[2], seed, w, 0, 0, 0, c[0] * k, c[1] * k, c[2] * k, a); else A_(m[0], m[1], m[2], 8, h[0], h[1], h[2], seed, w, 0, 0, 0, c[0] * k, c[1] * k, c[2] * k, 0); };
  const panel = (p, n, w, h, c, k, seed) => A_(p[0], p[1], p[2], 10, n[0], n[1], n[2], seed, w, h, 0, 0, c[0] * k, c[1] * k, c[2] * k, 0);
  function flame(p, dir, r, th, seed, big) {
    const len = r * (5 + 9 * th) * (big ? 1 : 1.15), w = r * 1.3;
    const c = V3.mad(p, dir, len * 0.5);
    A_(c[0], c[1], c[2], 2, dir[0] * len * 0.5, dir[1] * len * 0.5, dir[2] * len * 0.5, seed, w, 0, 0, th * 0.6, 1.0 * (0.55 + 0.7 * th), 0.40 * (0.55 + 0.7 * th), 0.10 * (0.55 + 0.7 * th), 0);
    const l2 = len * 0.5, c2 = V3.mad(p, dir, l2 * 0.5), th2 = Math.min(1.2, th + 0.12);
    A_(c2[0], c2[1], c2[2], 2, dir[0] * l2 * 0.5, dir[1] * l2 * 0.5, dir[2] * l2 * 0.5, seed + 0.37, r * 0.72, 0, 0, 1.0, 1.1 * (0.4 + 0.9 * th2), 0.72 * (0.4 + 0.9 * th2), 0.34 * (0.4 + 0.9 * th2), 0);
    glow(V3.mad(p, dir, r * 0.2), r * 2.3, AMBER, 0.25 + 0.5 * th);
    const n = big ? 8 : 3;
    const sd = V3.norm(V3.cross(dir, Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), su = V3.cross(dir, sd);
    for (let i = 0; i < n; i++) {
      const ph = fract(t_ * (0.9 + 0.4 * hash3(i, seed * 100 | 0, 7)) + i / n + seed);
      const a = hash3(i, 3, seed * 50 | 0) * TAU, rr = r * (0.35 + 0.95 * ph);
      const q = V3.add(V3.mad(p, dir, ph * len * 1.25), V3.add(V3.mul(sd, Math.cos(a) * rr), V3.mul(su, Math.sin(a) * rr)));
      streak(q, V3.mul(dir, len * 0.05), Math.max(0.12, r * 0.035), AMBER, 1.6 * (1 - ph) * (1 - ph) * (0.4 + th));
    }
  }
  let t_ = 0;

  /* ================= 帧组装 ================= */
  function frame(t, aspect) {
    t_ = t;
    nA = 0; nS = 0;
    const cam = camera(t, aspect), zone = cam.zone;
    const fr = { t, cam, zone, baked: zone ? 0.85 : 1.0, draws: [], drawsT: [], shadowDraws: [], shields: [], lights: [], gains: new Float32Array(32).fill(1), dust: { alpha: 0, envOff: [0, 0, 0], vel: [0, 0, 0] }, shadowFocus: [0, 0, 0], shadowExt: 620 };
    const D = (mesh, model, extra) => { const d = Object.assign({ mesh, model, heat: 0, heatR: 1, heatHot: 0, gain: 1 }, extra); fr.draws.push(d); fr.shadowDraws.push(d); return d; };
    const DT = (mesh, model, gain) => fr.drawsT.push({ mesh, model, heat: 0, heatR: 1, heatHot: 0, gain: gain === undefined ? 1 : gain });
    const L = (p, r, c, k) => { if (k > 0.003) fr.lights.push({ p, r, c: [c[0] * k, c[1] * k, c[2] * k] }); };
    const gains = fr.gains;
    const fs = flagState(t), fm = M4.trs(fs.p, fs.yaw, fs.pitch, fs.roll);
    const closed = zone === 'reactor' || zone === 'corridor';
    const ext = !closed;
    const thF = fs.th;
    // 发光组调制
    gains[1] = 0.55 + 0.9 * thF;
    gains[18] = 0.85 + 0.15 * Math.sin(t * 1.3);
    gains[22] = 0.72 + 0.38 * (0.5 + 0.5 * Math.sin(TAU * t / 5));
    gains[30] = 1.0 + 0.15 * Math.sin(TAU * t / 2.5);
    gains[31] = 0.75 + 0.4 * (0.5 + 0.5 * Math.sin(TAU * t / 4));

    /* ---- 护盾时序 ---- */
    const shAlpha = (t0) => (t < 7 ? 0.22 * (1 - sstep(0.5, 7, t)) : t < 70 ? sstep(t0, t0 + 0.5, t) : lerp(1, 0.22, sstep(70, 80, t)));
    const shDeploy = (t0, dur) => (t < 8 ? 1 : clamp((t - t0) / dur, 0, 1));
    const shExp = (t0, dur) => (t < 8 ? 1 : 0.84 + 0.16 * sstep(t0, t0 + dur, t));
    const shieldOn = t > 60.5 || t < 8.5;
    gains[26] = t < 7 ? 0.22 * (1 - sstep(0.5, 7, t)) : sstep(60.8, 62, t) * (1 - 0.78 * sstep(70, 80, t));
    const SHC = [0.22, 0.72, 1.0];

    if (ext) {
      /* ---- 旗舰 ---- */
      D(G.flag, fm);
      const aim = (() => {
        const k = sstep(39.3, 40.9, t) * (1 - sstep(48.2, 51.5, t));
        const d = V3.norm(V3.sub(rockPoint('A', RK.A.def.impact, t, 1), F.flag.pivot));
        return [Math.atan2(-d[2], d[0]) * k, Math.atan2(d[1], Math.hypot(d[0], d[2])) * k];
      })();
      const bm = M4.mul(fm, M4.mul(M4.trans(F.flag.pivot), M4.trs([0, 0, 0], aim[0], aim[1], 0)));
      D(G.barrel, bm);
      const muzzle = M4.xform(bm, F.barrel.muzzle), mdir = V3.norm(M4.dir(bm, [1, 0, 0]));
      F.flag.nozzles.forEach((n, i) => flame(M4.xform(fm, n.p), V3.norm(M4.dir(fm, [-1, 0, 0])), n.r, thF, i * 0.137 + 0.11, n.main));
      L(M4.xform(fm, [-640, 0, 0]), 520, AMBER, 1.0 * thF);
      L(M4.xform(fm, [-560, 0, 0]), 200, AMBER, 0.8 * thF);
      if (shieldOn) {
        const a = shAlpha(61.0);
        if (a > 0.01) {
          fr.shields.push({ model: M4.mul(fm, M4.trans([0, 8, 0])), scale: [650, 222, 240], shape: 0.74, color: SHC, deploy: shDeploy(61.0, 2.8), expand: shExp(61.0, 2.8), alpha: a * 0.9 });
          L([fs.p[0], 20, fs.p[2]], 620, SHC, 0.34 * a);
        }
      }
      /* ---- 悬浮炮台 ---- */
      FLOAT.forEach((_, i) => {
        const fp = floatPos(i, t), pa = pulseTurretAim(PT[F.flag.turrets.length + i], t);
        D(G.turret, M4.trs(fp, pa[0], pa[1], 0));
        glow(V3.add(fp, [0, -8, 0]), 9, CYAN, 0.35);
      });
      /* ---- 护卫舰 ---- */
      ships.forEach((s, si) => {
        const st = shipState(s, t), m = M4.trs(st.p, st.yaw, st.pitch, st.roll);
        const def = s.type === 'guard' ? F.guard : F.vanguard;
        D(s.type === 'guard' ? G.guard : G.vanguard, m);
        const back = V3.norm(M4.dir(m, [-1, 0, 0]));
        def.nozzles.forEach((n, i) => flame(M4.xform(m, n.p), back, n.r, st.th, si * 0.173 + i * 0.31, false));
        L(V3.mad(st.p, back, def.len * 0.5 + 30), 130, AMBER, 0.75 * st.th);
        if (shieldOn) {
          const t0 = s.type === 'guard' ? 61.7 + s.i * 0.2 : 62.5 + s.i * 0.16;
          const a = shAlpha(t0);
          if (a > 0.01) {
            const sc = s.type === 'guard' ? [118, 44, 54] : [132, 28, 66];
            fr.shields.push({ model: m, scale: sc, shape: 0.8, color: s.type === 'guard' ? [0.22, 0.70, 1.0] : [0.30, 0.80, 0.95], deploy: shDeploy(t0, 1.3), expand: shExp(t0, 1.3), alpha: a * 0.85 });
            L(st.p, 170, SHC, 0.30 * a);
          }
        }
      });
      /* ---- 小艇 ---- */
      SH.forEach((s, si) => {
        const st = shuttleState(s, t), m = M4.trs(st.p, st.yaw, st.pitch, 0);
        D(G.shuttle, m);
        const back = V3.norm(M4.dir(m, [-1, 0, 0]));
        F.shuttle.nozzles.forEach((n, i) => flame(M4.xform(m, n.p), back, n.r, st.th, si * 0.21 + i * 0.4, false));
        if (st.sp > 2) L(V3.mad(st.p, back, 18), 34, AMBER, 0.5 * st.th);
      });
      /* ---- 陨石 ---- */
      for (const id in RK) {
        const r = RK[id], P1 = rockPos(id, t, 1);
        if (V3.dist(P1, cam.pos) > 26000) continue;
        const broke = r.tBreak !== undefined && t >= r.tBreak;
        let heat = 0, heatR = 1, hot = 0;
        if (r.firstHit < 1e8 && t > r.firstHit - 0.05) {
          const fh = r.firstHit, tb = r.tBreak === undefined ? fh + 3 : r.tBreak;
          heat = sstep(fh, fh + (id === 'A' ? 3.2 : 1.3), t) * (1 - sstep(tb + (id === 'A' ? 2.5 : 2.0), tb + (id === 'A' ? 9 : 7), t));
          heatR = HEATR[id] * sstep(fh, tb + 0.8, t) + 4;
          hot = broke ? sstep(tb - 0.2, tb + 0.5, t) * (1 - sstep(tb + 1.5, tb + 8, t)) : 0;
        }
        if (broke) { for (const f of r.frags) D(f.mesh, fragModel(id, f, t), { heat, heatR, heatHot: hot }); }
        else D(G.rock[id].intact, M4.mul(M4.trans(P1), rockRot(id, t, 1)), { heat, heatR, heatHot: 0 });
        const P2 = rockPos(id, t, 2);
        if (V3.dist(P2, cam.pos) < 20000) D(G.rock[id].intact, M4.mul(M4.trans(P2), rockRot(id, t, 2)));
      }
      const s = envS(t);
      K.sparse.forEach((sp, i) => {
        const base = sp.pos[0] - s;
        for (let k = 0; k < 4; k++) {
          const x = base + k * D, dx = x - cam.pos[0];
          if (dx < -5000 || dx > 12500) continue;
          const sc = 1 - sstep(9500, 12000, dx);
          if (sc <= 0.01) continue;
          const m = M4.mul(M4.trans([x, sp.pos[1], sp.pos[2]]), M4.rotAxis(sp.axis, sp.ph + sp.w * t));
          D(G.sparse[i], sc < 0.999 ? M4.mul(m, M4.scale([sc, sc, sc])) : m);
        }
      });
      /* ---- 碎屑 ---- */
      for (const c of EV.chips) {
        const tau = t - c.t0; if (tau < 0 || tau > 44) continue;
        const g = easeG(tau), P = rockPos(c.rock, t, 1);
        const pl = V3.add(rockPoint(c.rock, c.pl, t, 1), V3.sub(P, rockPos(c.rock, t, 1)));
        const pos = [pl[0] + c.v[0] * g - DRIFT * g, pl[1] + c.v[1] * g, pl[2] + c.v[2] * g];
        if (V3.dist(pos, cam.pos) > 9000) continue;
        let m = M4.mul(M4.trans(pos), M4.rotAxis(c.ax, c.w * g));
        m = M4.mul(m, M4.scale([c.sc, c.sc, c.sc])); m = M4.mul(m, M4.trans(V3.mul(c.c, -1)));
        D(G.chips[c.ci], m, { heat: Math.max(0, 1 - tau / 3.5), heatR: 9, heatHot: 0 });
      }

      /* ---- 旗舰光束主炮 ---- */
      const beamT0 = 41.0, beamT1 = 47.6;
      const charging = t > 39.2 && t < beamT1 + 1.2;
      for (let i = 0; i < 8; i++) {
        const g = i < 2 ? sstep(39.2 + i * 0.15, 39.8 + i * 0.15, t) : sstep(39.5 + (i - 2) * 0.27, 39.9 + (i - 2) * 0.27, t);
        const off = 1 - sstep(beamT1, beamT1 + 2.2, t), on = t >= beamT0 && t < beamT1;
        gains[2 + i] = 0.05 + g * off * (on ? 1.5 + 0.4 * Math.sin(t * 31 + i * 1.3) : 1.0);
      }
      const Aimp = rockPoint('A', RK.A.def.impact, t, 1);
      if (charging) {
        const ch = sstep(39.6, beamT0, t), on = t >= beamT0 && t < beamT1, off = 1 - sstep(beamT1, beamT1 + 0.7, t);
        const sz = (3 + 22 * ch) * (on ? 1.0 + 0.1 * Math.sin(t * 37) : 1) * (t > beamT1 ? off : 1);
        if (sz > 0.3) { glow(muzzle, sz * 1.3, [0.5, 0.85, 1.0], (on ? 1.0 : 2.0 * ch) + 0.2); flare(muzzle, sz * 0.8, WHITE, (on ? 0.7 : 1.4 * ch)); L(muzzle, 260, [0.5, 0.85, 1.0], 1.4 * ch * off); }
        // 蓄势：向炮口汇聚的光屑
        if (t < beamT0) for (let i = 0; i < 14; i++) {
          const ph = fract(t * 1.6 + i / 14), a = hash3(i, 5, 9) * TAU, rr = 26 * (1 - ph);
          const q = V3.add(muzzle, V3.add(V3.mul(mdir, -30 * (1 - ph)), [Math.cos(a) * rr, Math.sin(a) * rr, Math.cos(a * 1.7) * rr * 0.6]));
          streak(q, V3.mul(mdir, 5 * (1 - ph) + 1), 0.5, CYAN, 1.4 * ph * ch);
        }
        if (t >= beamT0) {
          const Lb = V3.dist(muzzle, Aimp), bd = V3.norm(V3.sub(Aimp, muzzle));
          let head = muzzle, tail = muzzle, wd = 12, k = 1;
          if (t < beamT0 + Lb / 5000) head = V3.mad(muzzle, bd, (t - beamT0) * 5000);
          else if (t < beamT1) head = Aimp;
          else { const q = (t - beamT1) * 3500; tail = V3.mad(muzzle, bd, Math.min(q, Lb)); head = Aimp; k = 1 - sstep(beamT1, beamT1 + 0.45, t) * 0.75; if (q > Lb + 50) k = 0; }
          if (k > 0.01 && V3.dist(head, tail) > 2) {
            const c = V3.lerp(tail, head, 0.5), h = V3.mul(V3.sub(head, tail), 0.5);
            A_(c[0], c[1], c[2], 3, h[0], h[1], h[2], 0.31, wd * k, 0, 0, 1.0, 0.42, 0.82, 1.0, 0);
            A_(c[0], c[1], c[2], 3, h[0], h[1], h[2], 0.77, wd * 1.9 * k, 0, 0, 0.15, 0.20, 0.55, 1.0, 0);
            for (let q = 0; q < 3; q++) L(V3.lerp(tail, head, 0.15 + q * 0.35), 300, [0.45, 0.82, 1.0], 0.85 * k);
            // 起射光环
            for (let i = 0; i < 9; i++) {
              const tr = beamT0 + i * 0.75, age = t - tr; if (age < 0 || age > 0.9 || tr > beamT1) continue;
              ringO(V3.mad(muzzle, bd, 8 + age * 110), bd, 12 + age * 52, [0.5, 0.85, 1.0], 1.5 * (1 - age / 0.9), age / 0.9);
            }
            if (t < beamT1) {
              // 受击处
              const hit = t > beamT0 + Lb / 5000;
              if (hit) {
                glow(Aimp, 40 + 5 * Math.sin(t * 41), [0.6, 0.88, 1.0], 1.2); flare(Aimp, 28, WHITE, 1.3);
                L(Aimp, 460, [0.6, 0.88, 1.0], 1.2);
                for (let i = 0; i < 30; i++) {
                  const ph = fract(t * 1.9 + i / 30), a = hash3(i, 11, 3) * TAU, b = hash3(i, 4, 8);
                  const back = V3.mul(bd, -1), sd = V3.norm(V3.cross(bd, [0, 1, 0])), su = V3.cross(bd, sd);
                  const dirv = V3.norm(V3.add(V3.mul(back, 0.7 + b * 0.6), V3.add(V3.mul(sd, Math.cos(a) * 0.8), V3.mul(su, Math.sin(a) * 0.8))));
                  const q = V3.mad(Aimp, dirv, 6 + ph * (40 + 60 * b));
                  streak(q, V3.mul(dirv, 5 + 6 * b), 0.55, i % 3 ? [1.0, 0.75, 0.4] : [0.7, 0.9, 1.0], 2.4 * (1 - ph) * (1 - ph));
                }
                for (let i = 0; i < 5; i++) { const ph = fract(t * 0.7 + i / 5); smoke(V3.mad(Aimp, bd, -20 - ph * 60), 14 + ph * 30, [0.9, 0.6, 0.4], 0.5 * (1 - ph), 0.28 * (1 - ph), i * 0.37); }
                const ra = t - (beamT0 + Lb / 5000); if (ra < 1.2) ringO(Aimp, bd, 20 + ra * 190, [0.6, 0.9, 1.0], 1.6 * (1 - ra / 1.2), ra / 1.2);
              }
            }
          }
          // 停射后的余辉与光屑
          if (t >= beamT1) {
            const q = t - beamT1;
            for (let i = 0; i < 46; i++) {
              const u = hash3(i, 21, 5), born = u * 0.45, age = q - born; if (age < 0 || age > 1.8) continue;
              const along = u * Lb + age * (260 + 200 * hash3(i, 2, 6));
              const a = hash3(i, 9, 1) * TAU, rr = (6 + 16 * hash3(i, 7, 3)) * (0.4 + age);
              const sd = V3.norm(V3.cross(bd, [0, 1, 0])), su = V3.cross(bd, sd);
              const p = V3.add(V3.mad(muzzle, bd, along), V3.add(V3.mul(sd, Math.cos(a) * rr), V3.mul(su, Math.sin(a) * rr)));
              streak(p, V3.mul(bd, 7 + 8 * age), 0.5, [0.6, 0.88, 1.0], 1.8 * (1 - age / 1.8) * (1 - age / 1.8));
            }
          }
        }
      }

      /* ---- 脉冲能量弹 ---- */
      let pulseFlash = 0;
      for (const e of EV.pulses) {
        if (t < e.t0 || t > e.tArr + 0.02) continue;
        const u = (t - e.t0) / (e.tArr - e.t0), p = V3.lerp(e.p0, e.p1, u), d = V3.norm(V3.sub(e.p1, e.p0));
        const a = t - e.t0;
        if (a < 0.12) { flare(e.p0, 9 * (1 - a / 0.12) + 2, [0.6, 0.9, 1.0], 2.0 * (1 - a / 0.12)); pulseFlash = Math.max(pulseFlash, 1 - a / 0.12); }
        glow(p, 5.5, [0.45, 0.85, 1.0], 2.0);
        streak(V3.mad(p, d, -13), V3.mul(d, 13), 1.5, [0.55, 0.9, 1.0], 2.2);
        A_(p[0], p[1], p[2], 0, 0, 0, 0, 0, 11, 11, 0, 0, 0.10, 0.35, 0.6, 0);
      }
      if (pulseFlash > 0) { gains[16] = 0.3 + 2.5 * pulseFlash; L([fs.p[0] + 300, 80, 0], 520, [0.5, 0.85, 1.0], 0.5 * pulseFlash); }
      else gains[16] = t > 42 && t < 50 ? 0.5 : 0.22;
      /* ---- 近防炮弹流 ---- */
      let ciwsFlash = 0;
      for (const e of EV.ciws) {
        if (t < e.t0 || t > e.tArr + 0.02) continue;
        const u = (t - e.t0) / (e.tArr - e.t0), p = V3.lerp(e.p0, e.p1, u), d = V3.norm(V3.sub(e.p1, e.p0));
        const a = t - e.t0;
        if (a < 0.06) { flare(V3.add(e.p0, [0, 0, (e.barrel - 1) * 1.5]), 6 * (1 - a / 0.06) + 1.5, [1.0, 0.8, 0.5], 2.4 * (1 - a / 0.06)); ciwsFlash = Math.max(ciwsFlash, 1 - a / 0.06); }
        streak(V3.mad(p, d, -16), V3.mul(d, 16), 0.55, [1.0, 0.82, 0.5], 2.6);
        glow(p, 2.2, [1.0, 0.75, 0.4], 1.5);
      }
      gains[17] = 0.25 + 2.6 * ciwsFlash;
      if (ciwsFlash > 0) for (const si of CIWS_SHIPS) { const st = shipState(ships[si], t); L(V3.add(st.p, [20, 14, 0]), 150, [1.0, 0.75, 0.4], 0.9 * ciwsFlash); }
      /* ---- 导弹 ---- */
      for (const e of EV.missiles) {
        if (t < e.t0 || t > e.tHit + 4.2) continue;
        const lit = t >= e.tIgn && t < e.tHit;
        if (t < e.tHit) {
          const p = missilePos(e, t), p0 = missilePos(e, t - 0.03), p1 = missilePos(e, t + 0.03);
          const v = V3.sub(p1, p0), d = V3.norm(v);
          D(G.missile, M4.trs(p, Math.atan2(-d[2], d[0]), Math.atan2(d[1], Math.hypot(d[0], d[2]) + 1e-6), 0), { gain: lit ? 1 : 0.04 });
          if (lit) {
            const tl = V3.mad(p, d, -9);
            A_(V3.mad(tl, d, -6)[0], V3.mad(tl, d, -6)[1], V3.mad(tl, d, -6)[2], 2, d[0] * 6, d[1] * 6, d[2] * 6, e.t0, 1.5, 0, 0, 1, 2.2, 1.4, 0.6, 0);
            glow(tl, 5, [1.0, 0.75, 0.4], 2.0);
            L(tl, 70, [1.0, 0.7, 0.35], 0.8);
          } else if (t - e.t0 < 0.3) { smoke(V3.mad(e.P0, e.n, 4), 3, [0.6, 0.6, 0.65], 0.5, 0.3, e.t0); }
        }
        // 尾迹
        const tEnd = Math.min(t, e.tHit);
        for (let tk = e.tIgn; tk < tEnd; tk += 0.06) {
          const age = t - tk; if (age > 3.8) continue;
          const q0 = missilePos(e, tk), q1 = missilePos(e, Math.min(tk + 0.06, e.tHit));
          const f = age / 3.8, w = 0.9 + 2.2 * f;
          if (age < 0.5) trail(q0, q1, w * 0.7, [1.0, 0.72, 0.4], 1.5 * (1 - age / 0.5), 0, tk * 3.1);
          trail(q0, q1, w, [0.62, 0.6, 0.66], 0.55 * (1 - f) * (1 - f), 0.42 * (1 - f), tk * 3.1);
        }
      }
      /* ---- 命中爆闪 ---- */
      for (const e of EV.flashes) {
        const a = t - e.t; if (a < 0) continue;
        const dur = e.kind === 'missile' ? 1.3 : e.kind === 'pulse' ? 0.45 : 0.2;
        if (a > dur + (e.kind === 'missile' ? 4 : 0)) continue;
        const p = rockPoint(e.rock, e.pl, t, 1), u = a / dur;
        if (u < 1) {
          const k = 1 - u;
          flare(p, e.size * (0.5 + 0.8 * u), e.kind === 'pulse' ? [0.6, 0.9, 1.0] : [1.0, 0.8, 0.5], 2.6 * k * k);
          glow(p, e.size * (1.2 + 1.5 * u), e.kind === 'pulse' ? [0.45, 0.8, 1.0] : [1.0, 0.6, 0.25], 1.6 * k);
          ringB(p, e.size * (0.4 + 2.2 * u), e.kind === 'pulse' ? [0.55, 0.85, 1.0] : [1.0, 0.7, 0.4], 1.4 * k, u);
          L(p, e.size * 7, e.kind === 'pulse' ? [0.5, 0.85, 1.0] : [1.0, 0.65, 0.3], 2.0 * k * k * (e.kind === 'ciws' ? 0.4 : 1));
          const ns = e.kind === 'missile' ? 14 : e.kind === 'pulse' ? 6 : 3;
          for (let i = 0; i < ns; i++) {
            const a2 = hash3(i, e.t * 100 | 0, 3) * TAU, b = hash3(i, e.t * 100 | 0, 5), el = (hash3(i, e.t * 100 | 0, 7) - 0.5) * 2;
            const dv = [Math.cos(a2) * Math.sqrt(1 - el * el), el, Math.sin(a2) * Math.sqrt(1 - el * el)];
            const q = V3.mad(p, dv, e.size * (0.3 + 2.6 * u * (0.5 + b)));
            streak(q, V3.mul(dv, e.size * 0.35 * (1 - u) + 1), e.kind === 'ciws' ? 0.35 : 0.6, [1.0, 0.75, 0.4], 2.2 * k);
          }
        }
        if (e.kind === 'missile') {
          for (let i = 0; i < 7; i++) {
            const ph = a / (2.2 + i * 0.35); if (ph > 1) continue;
            const a2 = hash3(i, e.t * 100 | 0, 11) * TAU, el = (hash3(i, e.t * 100 | 0, 13) - 0.5) * 1.6;
            const off = [Math.cos(a2) * (10 + 40 * ph), el * 30 * ph, Math.sin(a2) * (10 + 40 * ph)];
            smoke(V3.add(p, off), 10 + 34 * ph, [0.55, 0.45, 0.4], 0.6 * (1 - ph) * (1 - ph), 0.5 * (1 - ph), i * 0.61 + e.t);
          }
        }
      }
      if (zone === 'bridge' || t > 11 && t < 21) {
        /* ---- 舰桥全息：舰队简化立体图形、光点、航迹、线带 ---- */
        const hc = [245, 100, 0], sc = 0.0085, sw = Math.sin(t * 0.7) * 0.12;
        const cy = Math.cos(sw), sy = Math.sin(sw);
        const hp = (x, y, z) => [hc[0] + (x * cy - z * sy) * sc, hc[1] + y * sc + 2, hc[2] + (x * sy + z * cy) * sc];
        for (let i = 0; i < 26; i++) {
          const x = -560 + i * 44.8, hw2 = Math.abs(x) > 350 ? 70 - (Math.abs(x) - 350) * 0.17 : 150;
          dot(hp(x, 0, hw2), 0.42, CYAN, 0.8); dot(hp(x, 0, -hw2), 0.42, CYAN, 0.8);
          if (i % 2 === 0) dot(hp(x, 0, 0), 0.34, CYAN, 0.6);
        }
        ships.forEach((s, si) => {
          const st = shipState(s, t), q = hp(st.p[0], st.p[1], st.p[2]);
          dot(q, 0.5, si % 3 ? CYAN : AMBER, 1.1);
          // 简化形体：沿航向的短条，长度取该舰实际长度
          streak(q, V3.mul([cy, 0, sy], (s.type === 'guard' ? 181 : 213) * sc * 0.5), 0.17, si % 3 ? CYAN : AMBER, 0.9);
          for (let k = 0; k < 3; k++) { const ph = fract(t * 0.45 + k / 3 + si * 0.13); trail(V3.mad(q, [-1, 0, 0], 60 * sc * ph), V3.mad(q, [-1, 0, 0], 60 * sc * (ph + 0.22)), 0.09, CYAN, 1.3 * (1 - ph), 0, si * 0.7 + k); }
        });
        // 旗舰：居中的长条形体，叠一层较宽的柔光
        streak(hp(0, 0, 0), V3.mul([cy, 0, sy], 560 * sc), 0.36, CYAN, 1.25);
        streak(hp(0, 0, 0), V3.mul([cy, 0, sy], 560 * sc), 1.1, CYAN, 0.28);
        for (const zz of [-170, 170]) for (let k = 0; k < 4; k++) { const ph = fract(t * 0.25 + k / 4); trail(hp(-600 + ph * 1200, 0, zz), hp(-600 + ph * 1200 + 260, 0, zz), 0.14, AMBER, 1.2 * Math.sin(ph * Math.PI), 0, k + zz); }
        for (let k = 0; k < 3; k++) { const ph = fract(t * 0.33 + k / 3); ringO([hc[0], hc[1] - 1 + ph * 7, hc[2]], [0, 1, 0], 2 + ph * 9, CYAN, 1.1 * (1 - ph), ph); }
        A_(hc[0], hc[1] - 5, hc[2], 3, 0, 4.5, 0, 0.5, 1.6, 0, 0, 0.18, 0.2, 0.6, 0.8, 0);
        L(hc, 85, CYAN, 0.42 + 0.1 * Math.sin(t * 9));
        L([245, 92, 52], 70, AMBER, 0.3); L([245, 92, -52], 70, AMBER, 0.3);
        // 投影层
        for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
          const x0 = -42 + i * 14 + 6;
          panel([245 + x0, 76 + 23.5, s * 38], [0, 0, -s], 4.6, 3.2, i % 2 ? CYAN : AMBER, 0.9, i * 0.17 + s * 0.3);
          if (i % 2 === 0) panel([245 + x0, 76 + 26, s * 43.5], [0, 0, -s], 6.2, 4.2, CYAN, 0.7, i * 0.29 + 0.5);
        }
        for (const s of [-1, 1]) { panel([245 + 48, 76 + 27, s * 54], [-1, 0, 0], 4, 9, CYAN, 0.8, 0.77 + s * 0.2); panel([245 - 40, 76 + 40, s * 20], [1, 0, 0], 14, 6, CYAN, 0.6, 0.41 + s * 0.1); }
      }
    }

    /* ---- 舰内空间 ---- */
    if (zone === 'reactor' || !closed) {
      if (!closed) {
        D(G.bridge, M4.trans(I.bridge.origin)); DT(G.bridgeT, M4.trans(I.bridge.origin));
        D(G.hangar, M4.trans(I.hangar.origin)); DT(G.hangarT, M4.trans(I.hangar.origin));
        if (zone === 'hangar') {
          L([60, 6, 150], 170, [1.0, 0.8, 0.55], 0.5); L([-100, 8, 99], 130, AMBER, 0.35); L([40, 8, 99], 130, AMBER, 0.35); L([180, 8, 99], 130, AMBER, 0.35);
          panel([60, 7, 158.6], [0, 0, 1], 100, 23, CYAN, 0.10, 0.3);
        }
      }
    }
    if (zone === 'reactor') {
      const o = I.reactor.origin, br = gains[22];
      D(G.reactor, M4.trans(o));
      L([o[0], 0, o[2]], 300, [0.35, 0.85, 1.0], 0.75 * br); L([o[0], 75, o[2]], 190, [0.35, 0.85, 1.0], 0.35 * br); L([o[0], -75, o[2]], 190, [0.35, 0.85, 1.0], 0.35 * br);
      const ry = [-75, -25, 25, 75], rn = [4, -3, 3, -5];
      I.reactor.rings.forEach((r, i) => {
        let m = M4.mul(M4.trans([o[0], ry[i], o[2]]), M4.trs([0, 0, 0], TAU * rn[i] * t / T + i * 0.9, 0, 0));
        m = M4.mul(m, M4.trans(V3.mul(r.c, -1)));
        D(G.rings[i], m);
      });
      [-36, 36].forEach((y, i) => {
        let m = M4.mul(M4.trans([o[0], y, o[2]]), M4.trs([0, 0, 0], TAU * (i ? -2 : 3) * t / T, 0, 0));
        m = M4.mul(m, M4.trans(V3.mul(I.reactor.sleeve.c, -1)));
        D(G.sleeve, m);
      });
    }
    if (zone === 'corridor') {
      const o = I.corridor.origin;
      D(G.corridor, M4.trans(o)); DT(G.corridorT, M4.trans(o));
      L(V3.add(o, I.corridor.cavity), 240, [0.6, 0.92, 1.0], 1.5 * gains[31]); L(V3.add(o, [120, 40, 55]), 150, CYAN, 0.4);
      const cyc = 8;
      let li = 0;
      for (let r = 0; r < 4; r++) {
        const z = r % 2 ? 69 : 41, y = r < 2 ? 16 : 38;
        const ph = fract(t / cyc + (r % 2) * 0.5);
        for (let j = -1; j < 6; j++) {
          const hx = 40 + 50 * j + 50 * sstep(0, 0.4, ph);
          const sc = sstep(-6, 26, hx) * (1 - sstep(296, 322, hx));
          if (sc < 0.02) continue;
          const p = V3.add(o, [hx, y, z]);
          let m = M4.mul(M4.trans(p), M4.scale([sc, sc, sc])); m = M4.mul(m, M4.trans(V3.mul(I.corridor.block.c, -1)));
          D(G.block, m); DT(G.blockT, m);
          if (li < 4 && V3.dist(p, cam.pos) < 130) { L(p, 46, [0.4, 0.9, 1.0], 0.7 * sc); li++; }
        }
      }
      for (const x of [90, 240]) for (const z of [41, 69]) {
        const ph = fract(t / cyc + (z > 50 ? 0.5 : 0)), op = 1 - sstep(0.42, 0.62, ph) + sstep(0.9, 1.0, ph);
        const y = 20 + 5 * clamp(op, 0, 1);
        const p = V3.add(o, [x, y, z]);
        let m = M4.mul(M4.trans(p), M4.trans(V3.mul(I.corridor.jaw.c, -1)));
        D(G.jaw, m);
        if (op < 0.3) L(V3.add(o, [x, 19, z]), 30, AMBER, 0.6 * (1 - op / 0.3));
      }
    }

    /* ---- 漂浮物 ---- */
    if (!zone) {
      const c0 = camRaw(t - 0.03), c1 = camRaw(t + 0.03);
      const cv = c0.shot === c1.shot ? V3.mul(V3.sub(c1.pos, c0.pos), 1 / 0.06) : [0, 0, 0];
      fr.dust.alpha = 1; fr.dust.envOff = [envS(t), 0, 0]; fr.dust.vel = [-speed(t) - cv[0], -cv[1], -cv[2]];
    }
    fr.shadowFocus = V3.mad(cam.pos, cam.fwd, zone ? 130 : 300);
    fr.shadowExt = zone ? 400 : 640;

    /* ---- 灯光排序 ---- */
    const lights = fr.lights;
    for (const l of lights) l.imp = Math.max(l.c[0], l.c[1], l.c[2]) * l.r / (1 + V3.dist(l.p, cam.pos) / l.r);
    lights.sort((a, b) => b.imp - a.imp);
    if (lights.length > 16) lights.length = 16;
    const fxData = renderer.fxData;
    fxData.set(fxS.subarray(0, nS * 16), 0); fxData.set(fxA.subarray(0, nA * 16), nS * 16);
    fr.fxN = nS + nA;
    return fr;
  }

  return { T, frame, camera, camRaw, envS, speed, ships, SH, RK, EV, zoneOf, D, BREAK };
};
