(function (root) {
  'use strict';

  const App = (root.StarshipApp = root.StarshipApp || {});
  const M = App.Math;
  const {
    clamp, lerp, smoothstep, smootherstep, mulberry32,
    v3Add, v3Sub, v3Scale, v3Lerp, v3Norm, v3Cross,
    m4Identity, m4ComposeTRS, m4FromBasis, m4TransformPoint,
    evalTrack, evalScalarTrack, bezier3, bezier3Tan
  } = M;

  const DURATION = 78.0;

  // Exact integer-second export chunks summing strictly to 78.0s (exact integers at 3fps & 60fps!)
  const RUNS = [
    { id: 'establish',              start: 0.0,  duration: 14.0 },
    { id: 'hull_and_hangar',        start: 14.0, duration: 12.0 },
    { id: 'interiors_bridge_core',  start: 26.0, duration: 12.0 },
    { id: 'interior_corridor_exit', start: 38.0, duration: 7.0  },
    { id: 'combat',                 start: 45.0, duration: 21.0 },
    { id: 'shield_and_accel',       start: 66.0, duration: 12.0 }
  ];

  // Shared seamless loop endpoint pose (t = 0.0 === t = 78.0 EXACTLY!)
  const LOOP_CAM_POS = [1380, 340, -1060];
  const LOOP_CAM_TGT = [0, 18, 90];
  const LOOP_CAM_FOV = 0.86;
  const LOOP_CAM_POS_TAN = [-120, -24, 140]; // smooth forward-inward gliding tangent across seam!
  const LOOP_CAM_TGT_TAN = [0, -2, 20];

  // -------------------------------------------------------------------------
  // Build Deterministic Fleet Formation (1 Flagship + 16 Close + 20 Forward = 37 Capital Ships!)
  // -------------------------------------------------------------------------
  function createFleetLayout() {
    const rng = mulberry32(202607);
    const escorts = [];

    // 16 Close Escorts (近卫舰): compact inner/flanking/aft protective ring across varied altitudes!
    const closeSlots = [
      // Hero foreground starboard & port flyby guards!
      { p: [540, -105, -240],  spread: [160, -20, -30],  shadow: true },
      { p: [-480, 85, -180],   spread: [-150, 20, -20],  shadow: true },
      // Mid flank guards
      { p: [470, 165, 190],    spread: [130, 30, 20],    shadow: true },
      { p: [-510, -145, 220],  spread: [-130, -35, 20],  shadow: true },
      { p: [690, 45, 80],      spread: [160, 15, 0],     shadow: false },
      { p: [-680, 15, 110],    spread: [-160, 10, 0],    shadow: false },
      // Dorsal / ventral close cover
      { p: [270, 245, -110],   spread: [80, 55, 0],      shadow: false },
      { p: [-290, -230, -90],  spread: [-85, -50, 0],    shadow: false },
      { p: [330, -195, 310],   spread: [95, -40, 25],    shadow: false },
      { p: [-340, 225, 290],   spread: [-95, 45, 25],    shadow: false },
      // Aft trailing guard columns (fading into depth behind flagship!)
      { p: [360, 55, -660],    spread: [110, 10, -40],   shadow: false },
      { p: [-380, -40, -640],  spread: [-110, -10, -40], shadow: false },
      { p: [640, -155, -880],  spread: [140, -25, -50],  shadow: false },
      { p: [-620, 180, -920],  spread: [-140, 30, -50],  shadow: false },
      { p: [180, 160, -1140],  spread: [70, 25, -60],    shadow: false },
      { p: [-240, -185, -1220],spread: [-70, -25, -60],  shadow: false }
    ];
    closeSlots.forEach((s, i) => {
      escorts.push({
        id: i,
        type: 'close',
        basePos: s.p,
        spreadVec: s.spread,
        shadow: s.shadow,
        seed: 1.0 + i * 1.37,
        phase: rng() * Math.PI * 2,
        amp: [14 + rng() * 16, 10 + rng() * 12, 16 + rng() * 18],
        shieldDelay: 0.45 + Math.hypot(s.p[0], s.p[1], s.p[2]) / 1600 * 2.8
      });
    });

    // 20 Forward Escorts (前卫舰): splayed outer vanguard, missile wings far ahead & wide!
    const forwardSlots = [
      // Hero foreground starboard & port missile frigates (clearly framed in combat!)
      { p: [580, 120, 440],    spread: [155, 25, 30],    shadow: true,  heroMissile: true },
      { p: [-560, 110, 470],   spread: [-155, 25, 30],   shadow: true,  heroMissile: true },
      { p: [450, -135, 580],   spread: [120, -25, 45],   shadow: false, heroMissile: true },
      { p: [-440, -120, 610],  spread: [-120, -25, 45],  shadow: false, heroMissile: true },
      // Wide outer flanking echelon
      { p: [960, -40, 260],    spread: [190, 0, 20],     shadow: false, heroMissile: true },
      { p: [-940, 60, 280],    spread: [-190, 15, 20],   shadow: false, heroMissile: true },
      { p: [1080, -175, -180], spread: [210, -25, 0],     shadow: false },
      { p: [-1060, -200, -160],spread: [-210, -35, 0],   shadow: false },
      // High/low vanguard spearhead screen
      { p: [280, 310, 680],    spread: [90, 65, 50],     shadow: false },
      { p: [-290, 290, 720],   spread: [-90, 60, 50],    shadow: false },
      { p: [310, -295, 710],   spread: [90, -60, 50],    shadow: false },
      { p: [-320, -280, 690],  spread: [-90, -55, 50],   shadow: false },
      // Outer deep wing tips
      { p: [840, 270, 620],    spread: [180, 45, 40],    shadow: false },
      { p: [-860, -260, 640],  spread: [-180, -45, 40],  shadow: false },
      { p: [1220, -110, 520],  spread: [220, -15, 35],   shadow: false },
      { p: [-1180, 140, 540],  spread: [-220, 20, 35],   shadow: false },
      // Trailing mid-outer rear reserve lines (gives astonishing deep fleet depth!)
      { p: [880, 130, -620],   spread: [170, 25, -40],   shadow: false },
      { p: [-910, -120, -680], spread: [-170, -20, -40], shadow: false },
      { p: [640, 295, -1280],  spread: [140, 45, -70],   shadow: false },
      { p: [-670, -255, -1350],spread: [-140, -40, -70], shadow: false }
    ];
    forwardSlots.forEach((s, i) => {
      escorts.push({
        id: 16 + i,
        type: 'forward',
        basePos: s.p,
        spreadVec: s.spread,
        shadow: !!s.shadow,
        heroMissile: !!s.heroMissile,
        seed: 20.0 + i * 1.91,
        phase: rng() * Math.PI * 2,
        amp: [18 + rng() * 18, 12 + rng() * 14, 20 + rng() * 20],
        shieldDelay: 0.75 + Math.hypot(s.p[0], s.p[1], s.p[2]) / 1600 * 3.1
      });
    });

    // Ambient framing asteroids in repeating forward corridor box
    const ambient = [];
    for (let i = 0; i < 20; i++) {
      const side = (i % 2 === 0 ? 1 : -1);
      const x = side * (620 + rng() * 1650);
      const y = (rng() - 0.5) * 1150;
      const zBase = rng() * 6800 - 1800;
      ambient.push({
        proto: i % 4,
        x, y, zBase,
        scale: 1.0, // strictly exact 1.0 shared voxel grid! Size variety comes from proto rx/ry/rz!
        rx: rng() * 6.28, ry: rng() * 6.28, rz: rng() * 6.28,
        srx: (rng() - 0.5) * 0.16, sry: (rng() - 0.5) * 0.18
      });
    }

    // Cosmic drifting dust motes (wrap deterministically inside loop distance!)
    const dust = [];
    for (let i = 0; i < 520; i++) {
      dust.push({
        x: (rng() - 0.5) * 3200,
        y: (rng() - 0.5) * 1700,
        z0: rng() * 4400 - 1400,
        size: 1.8 + rng() * 4.2,
        tint: rng(),
        bright: 0.35 + rng() * 0.65
      });
    }

    // Scattered ambient debris chunks floating past during acceleration & aftermath
    const debrisDef = [];
    for (let i = 0; i < 52; i++) {
      const a = rng() * Math.PI * 2;
      const rad = 180 + rng() * 980;
      debrisDef.push({
        proto: i % 3,
        x: Math.cos(a) * rad,
        y: Math.sin(a) * rad * 0.65,
        z0: rng() * 4200 - 1200,
        scale: 1.0, // strictly exact 1.0 shared voxel grid!
        spin: [(rng() - 0.5) * 1.2, (rng() - 0.5) * 1.2, (rng() - 0.5) * 1.0],
        r0: [rng() * 6.28, rng() * 6.28, rng() * 6.28]
      });
    }

    // Pre-computed missile salvo definitions (14 dramatic curved arcs from outstretched Forward Escorts -> Hero D!)
    const missileSalv = [];
    const firingShips = [16, 17, 18, 19, 20, 21]; // hero forward escorts!
    for (let i = 0; i < 14; i++) {
      const shipIdx = firingShips[i % firingShips.length];
      const cellIdx = (i * 3) % 12;
      const launchT = 52.35 + i * 0.28;
      const flightDur = 3.55 + (i % 3) * 0.32;
      const arcSign = (i % 2 === 0 ? 1 : -1);
      missileSalv.push({
        shipIdx,
        cellIdx,
        launchT,
        impactT: launchT + flightDur,
        arcLift: 165 + (i % 4) * 58,
        arcSide: arcSign * (135 + (i % 3) * 65),
        targetOff: [(rng() - 0.5) * 68, (rng() - 0.5) * 52, (rng() - 0.5) * 55]
      });
    }

    return { escorts, ambient, dust, debrisDef, missileSalv };
  }

  // Exact hero asteroid target positions relative to engagement anchor `clusterZ(t)`!
  const HERO_DEF = [
    // 0: Hero A — Colossal Main Beam Monolith (sliced in half right down center!)
    { off: [-25, 22, 0],     kind: 'beam',    hitT: 46.65, splitT: 47.75 },
    // 1: Hero B1 — Pulse Turret target (starboard-mid)
    { off: [235, 85, -130],  kind: 'pulse',   hitT: 49.4,  splitT: 51.0 },
    // 2: Hero B2 — Pulse Turret target (port-lower)
    { off: [-240, -78, -95], kind: 'pulse',   hitT: 50.1,  splitT: 52.1 },
    // 3: Hero C1 — CIWS small rock (starboard close!)
    { off: [310, -45, -260], kind: 'ciws',    hitT: 50.8,  splitT: 51.8 },
    // 4: Hero C2 — CIWS small rock (port close!)
    { off: [-325, 90, -245], kind: 'ciws',    hitT: 51.6,  splitT: 52.7 },
    // 5: Hero D — Giant Arched Missile Target (shattered by delayed multi-missile rupture!)
    { off: [110, -35, 190],  kind: 'missile', hitT: 56.2,  splitT: 58.15 }
  ];

  // Exact periodic normalized distance integral [0..1] across 78.0s so wrap objects match EXACTLY at t=0 & t=78!
  function evalLoopDistFrac(t) {
    // Periodic harmonic speed integral: f(0)=0, f(78)=1, faster during 68..78 & 0..6!
    const u = t / DURATION;
    return u + 0.032 * Math.sin(u * Math.PI * 2);
  }
  function evalFleetSpeed(t) {
    // 0..5.0: eases from 0.85 boost down to cruise 0.16; 68..78: accelerates up to 0.85!
    if (t < 6.0) return lerp(0.85, 0.16, smootherstep(0.0, 6.0, t));
    if (t < 68.5) return 0.16;
    return lerp(0.16, 0.85, smootherstep(68.5, 78.0, t));
  }

  // Exact relative cluster Z offset over the 78s loop:
  // Approaches smoothly during 0..45s -> holds in firing sweet spot 45..66s -> sweeps far aft (-1850) by 77s!
  function evalClusterZ(t) {
    const keys = [
      { t: 0.0,  v: [2750], outT: [-58] },
      { t: 18.0, v: [1880] },
      { t: 38.0, v: [1420] },
      { t: 45.0, v: [1300] },
      { t: 54.0, v: [1220] },
      { t: 65.5, v: [1160], outT: [-28] },
      { t: 72.0, v: [280],  outT: [-270] },
      { t: 78.0, v: [-1580], inT: [-320] }
    ];
    return evalTrack(keys, t)[0];
  }

  // Fresh untouched upcoming cluster enters far ahead at t=68..78s, landing EXACTLY on Z=2750 at t=78!
  function evalFreshClusterZ(t) {
    // At t=78.0, Z = 2750 matches t=0.0's Active Cluster A!
    return 2750 + (78.0 - t) * 285;
  }

  // Evaluate Bridge 3D Fleet Hologram line geometry (animated ships, trajectories, target rings!)
  function buildHoloLines(t, state) {
    const lines = [];
    const cyan = [0.24, 0.90, 1.0, 0.72];
    const cyanDim = [0.16, 0.56, 0.78, 0.35];
    const amber = [1.0, 0.68, 0.22, 0.85];

    // Orbital tactical ring grids
    for (let r = 0; r < 3; r++) {
      const rad = 5.5 + r * 3.8;
      const y = -3.0 + r * 0.4;
      const segs = 32;
      for (let i = 0; i < segs; i++) {
        if (r === 1 && (i % 4 === 3)) continue;
        const a0 = (i / segs) * Math.PI * 2 + t * (r % 2 ? -0.18 : 0.12);
        const a1 = ((i + 1) / segs) * Math.PI * 2 + t * (r % 2 ? -0.18 : 0.12);
        lines.push({
          p0: [Math.cos(a0) * rad, y, Math.sin(a0) * rad],
          p1: [Math.cos(a1) * rad, y, Math.sin(a1) * rad],
          c0: r === 0 ? amber : cyanDim,
          c1: r === 0 ? amber : cyanDim
        });
      }
    }

    // Crosshair axes
    lines.push({ p0: [-14, -3, 0], p1: [14, -3, 0], c0: cyanDim, c1: cyanDim });
    lines.push({ p0: [0, -3, -14], p1: [0, -3, 14], c0: cyanDim, c1: cyanDim });

    // Miniature flagship chevron wireframe right at center
    const fs = [
      [[0, 0.6, 5.2], [1.8, 0, -3.5]],
      [[0, 0.6, 5.2], [-1.8, 0, -3.5]],
      [[1.8, 0, -3.5], [0, -0.5, -5.0]],
      [[-1.8, 0, -3.5], [0, -0.5, -5.0]],
      [[1.8, 0, -3.5], [-1.8, 0, -3.5]],
      [[0.9, 0.3, 1.5], [0.9, 0.3, 5.4]],
      [[-0.9, 0.3, 1.5], [-0.9, 0.3, 5.4]]
    ];
    for (const seg of fs) {
      lines.push({ p0: seg[0], p1: seg[1], c0: amber, c1: amber });
    }

    // Escort dots & heading vectors mapped cleanly into hologram scale!
    const s = 0.0082;
    for (let i = 0; i < state.escorts.length; i++) {
      const sh = state.escorts[i];
      const hx = sh.pos[0] * s;
      const hy = sh.pos[1] * s * 0.9;
      const hz = sh.pos[2] * s;
      const col = sh.type === 'close' ? cyan : amber;
      lines.push({ p0: [hx, hy, hz - 0.55], p1: [hx, hy, hz + 0.85], c0: cyanDim, c1: col });
      lines.push({ p0: [hx - 0.32, hy, hz], p1: [hx + 0.32, hy, hz], c0: col, c1: col });
      // Drop line to tactical ring plane
      if (i % 3 === 0) {
        lines.push({ p0: [hx, -3.0, hz], p1: [hx, hy, hz], c0: [0.12, 0.45, 0.65, 0.22], c1: [0.18, 0.6, 0.8, 0.32] });
      }
    }

    // Projected incoming asteroid target markers forward!
    const cz = clamp(state.clusterZ * s, 6.0, 12.0);
    for (let i = 0; i < 3; i++) {
      const ang = t * 0.9 + i * 2.1;
      const ax = (i - 1) * 2.4;
      const az = cz + (i === 0 ? 0 : 1.2);
      const r = 1.0;
      lines.push({ p0: [ax - r, 0, az], p1: [ax + r, 0, az], c0: amber, c1: amber });
      lines.push({ p0: [ax, -r, az], p1: [ax, r, az], c0: amber, c1: amber });
      lines.push({ p0: [ax, Math.sin(ang) * r, az - r], p1: [ax, Math.sin(ang) * r, az + r], c0: cyan, c1: amber });
    }
    return lines;
  }

  class Timeline {
    constructor(assets) {
      this.assets = assets;
      this.duration = DURATION;
      this.runs = RUNS;
      this.layout = createFleetLayout();
      this.rngDustSeed = 777;
    }

    evaluate(rawTime) {
      // Loop cleanly in [0, DURATION)
      const t = ((rawTime % DURATION) + DURATION) % DURATION;
      const thrustBoost = evalFleetSpeed(t);
      const distance = t * 180 + smoothstep(68.5, 78.0, t) * 820;

      // Determine active scene mode & camera rig
      let mode = 'exterior';
      if (t >= 19.4 && t < 26.0) mode = 'hangar';
      else if (t >= 26.0 && t < 32.0) mode = 'bridge';
      else if (t >= 32.0 && t < 38.0) mode = 'atrium';
      else if (t >= 38.0 && t < 45.0) mode = 'corridor';

      // Spread factor before combat so firing lanes open dramatically!
      const spreadFactor = smoothstep(39.0, 46.5, t) * (1.0 - smoothstep(62.0, 74.0, t));

      // Flagship subtle cruise oscillation (periodic in 78.0s!)
      const wLoop = (Math.PI * 2) / DURATION;
      const fsPos = [Math.sin(t * wLoop * 2) * 8, Math.sin(t * wLoop * 3) * 5, 0];
      const fsRot = [Math.sin(t * wLoop * 2) * 0.006, Math.sin(t * wLoop * 1) * 0.008, Math.sin(t * wLoop * 3) * 0.01];
      const fsMat = m4ComposeTRS(fsPos, fsRot[0], fsRot[1], fsRot[2], 1, 1, 1);

      // Flagship Shield Envelope:
      // Smoothly dissolves at 0..5.2s (continuing t=78 state!); activates dramatically at 65.6..78.0s!
      let fsShieldExpand = 0.0, fsShieldInt = 0.0;
      if (t < 5.4) {
        fsShieldExpand = 1.0;
        fsShieldInt = lerp(0.72, 0.0, smootherstep(0.0, 5.2, t));
      } else if (t >= 65.6) {
        fsShieldExpand = smootherstep(65.6, 68.8, t);
        fsShieldInt = smoothstep(65.6, 66.8, t) * lerp(0.95, 0.72, smoothstep(71.5, 78.0, t));
      }

      // Main Beam Cannon states (amber charge -> blazing continuous lance -> taper shutoff!)
      const beamCharge = smoothstep(45.2, 46.6, t) * (1.0 - smoothstep(51.4, 52.3, t));
      const beamFire = smoothstep(46.55, 46.78, t) * (1.0 - smoothstep(51.55, 52.55, t));
      const amberBoost = 1.0 + beamCharge * 1.4 + beamFire * 1.8;

      const flagship = {
        pos: fsPos,
        mat: fsMat,
        shieldExpand: fsShieldExpand,
        shieldInt: fsShieldInt,
        shieldWash: clamp(fsShieldInt * 0.72 + (fsShieldExpand > 0.05 && fsShieldExpand < 0.98 ? 0.5 : 0), 0, 1)
      };

      // Evaluate Escorts (16 close + 20 forward = 36 escorts!)
      const escorts = [];
      const plumes = [];

      for (const td of this.assets.flagship.thrusters) {
        plumes.push({
          isFlagship: true,
          pos: m4TransformPoint(fsMat, td.pos),
          shipMat: fsMat,
          radius: td.radius,
          length: td.length,
          boost: thrustBoost,
          power: td.power
        });
      }

      for (const ed of this.layout.escorts) {
        const px = ed.basePos[0] + ed.spreadVec[0] * spreadFactor + Math.sin(t * wLoop * 3 + ed.phase) * ed.amp[0];
        const py = ed.basePos[1] + ed.spreadVec[1] * spreadFactor + Math.cos(t * wLoop * 2 + ed.phase) * ed.amp[1];
        const pz = ed.basePos[2] + ed.spreadVec[2] * spreadFactor + Math.sin(t * wLoop * 2 + ed.phase * 1.3) * ed.amp[2];
        const pitch = Math.sin(t * wLoop * 2 + ed.phase) * 0.015;
        const yaw = Math.sin(t * wLoop * 1 + ed.phase) * 0.018 + (ed.basePos[0] > 0 ? 1 : -1) * spreadFactor * 0.035;
        const roll = Math.cos(t * wLoop * 3 + ed.phase) * 0.025;
        const mat = m4ComposeTRS([px, py, pz], pitch, yaw, roll, 1, 1, 1);

        // Shield activation cascade outward across fleet!
        let shExp = 0, shInt = 0;
        if (t < 5.6) {
          shExp = 1.0;
          shInt = lerp(0.70, 0.0, smootherstep(0.0, Math.max(1.5, 5.2 - ed.shieldDelay * 0.35), t));
        } else if (t >= 65.6 + ed.shieldDelay) {
          const st = t - (65.6 + ed.shieldDelay);
          shExp = smootherstep(0.0, 2.2, st);
          shInt = smoothstep(0.0, 0.65, st) * lerp(0.95, 0.70, smoothstep(72.0, 78.0, t));
        }

        const asset = ed.type === 'close' ? this.assets.closeEscort : this.assets.forwardEscort;
        const ciwsMats = null;
        const escortObj = {
          id: ed.id,
          type: ed.type,
          pos: [px, py, pz],
          mat,
          shadow: ed.shadow,
          seed: ed.seed,
          shieldExpand: shExp,
          shieldInt: shInt,
          shieldWash: clamp(shInt * 0.65, 0, 0.85),
          ciws: ed.type === 'close' ? [] : null
        };
        escorts.push(escortObj);

        for (const td of asset.thrusters) {
          plumes.push({
            isFlagship: false,
            pos: m4TransformPoint(mat, td.pos),
            shipMat: mat,
            radius: td.radius,
            length: td.length,
            boost: thrustBoost,
            power: td.power
          });
        }
      }

      // Evaluate Hero Asteroids (Cluster A — engaged & fractured!)
      const clusterZ = evalClusterZ(t);
      const heroWorldCenters = [];
      const heroAsteroids = [];
      const smoke = [];
      const sprites = [];
      const trails = [];
      const lights = [];

      // Core thruster warm-cyan bounce light right behind flagship engines!
      lights.push({
        pos: m4TransformPoint(fsMat, [0, 0, -610]),
        radius: 560,
        col: [0.35, 0.82, 1.35 * (0.65 + thrustBoost * 1.45)]
      });
      // Drifting incandescent cyan thruster-wake sparks fanning out aft of the 10 nozzles!
      const sparkLoop = evalLoopDistFrac(t);
      for (let sk = 0; sk < 42; sk++) {
        const td = this.assets.flagship.thrusters[sk % this.assets.flagship.thrusters.length];
        const age = ((sparkLoop * 96 + sk * 0.237) % 1.0);
        const sDist = age * td.length * (1.05 + thrustBoost * 1.25);
        const spreadR = age * td.radius * (1.1 + thrustBoost * 0.6);
        const ang = sk * 2.399 + t * 1.4;
        const localSpark = [
          td.pos[0] + Math.cos(ang) * spreadR,
          td.pos[1] + Math.sin(ang) * spreadR,
          td.pos[2] - sDist
        ];
        sprites.push({
          pos: m4TransformPoint(fsMat, localSpark),
          size: (2.2 + (sk % 3) * 1.2) * (1.0 - age * 0.45),
          dir: [0, 0, -1],
          stretch: 16 + thrustBoost * 34,
          col: [0.42, 0.90, 1.55, (1.0 - age) * (0.35 + thrustBoost * 0.45)]
        });
      }

      for (let i = 0; i < HERO_DEF.length; i++) {
        const hd = HERO_DEF[i];
        const center = [hd.off[0], hd.off[1], clusterZ + hd.off[2]];
        heroWorldCenters.push(center);

        // Hide destroyed Cluster A strictly after it sweeps far behind stern/camera (Z < -1200)
        const visible = (clusterZ > -1450);
        const dtHit = t - hd.hitT;
        const dtSplit = t - hd.splitT;

        // Molten crack glow ramps on hit, blazes on split, cools quickly into gritty dark stone with glowing veins!
        let glow = 0.0;
        if (dtHit > 0) {
          const rise = smoothstep(0.0, 0.85, dtHit);
          const cool = Math.exp(-Math.max(0, dtSplit) * 0.52);
          glow = rise * cool * (hd.kind === 'beam' ? 4.8 : hd.kind === 'missile' ? 4.4 : 3.2);
        }

        const chunkStates = [];
        const assetChunks = this.assets.heroAsteroids[i].chunks;
        for (let ci = 0; ci < assetChunks.length; ci++) {
          const ac = assetChunks[ci];
          let disp = [0, 0, 0];
          let rot = [0, 0, 0];
          if (dtSplit > 0) {
            // Smooth physical separation: initial forceful burst + steady coasting drift!
            const speedBase = hd.kind === 'beam'
              ? (ac.group === 'halfL' || ac.group === 'halfR' ? 28.0 : 54.0)
              : hd.kind === 'missile'
                ? 44.0
                : hd.kind === 'pulse'
                  ? 34.0
                  : 42.0;
            const travel = (1.0 - Math.exp(-dtSplit * 0.85)) * speedBase * 1.6 + dtSplit * speedBase * 0.55;
            disp = v3Scale(ac.dir, travel);
            rot = [ac.spin[0] * dtSplit * 0.85, ac.spin[1] * dtSplit * 0.85, ac.spin[2] * dtSplit * 0.85];
          }
          // Subtle natural whole-rock slow tumble before split
          const baseRot = t * 0.015 * (i % 2 ? 1 : -1);
          const cMat = m4ComposeTRS(
            [center[0] + disp[0], center[1] + disp[1], center[2] + disp[2]],
            rot[0] + baseRot * 0.6, rot[1] + baseRot, rot[2],
            1, 1, 1
          );
          chunkStates.push({ idx: ci, mat: cMat, glow: ac.group === 'core' ? glow * 1.3 : glow });
        }
        heroAsteroids.push({ id: i, visible, chunks: chunkStates, center });
      }

      // Render Fresh Untouched Upcoming Cluster B far ahead during shield/accel (68..78s) for ZERO-POP loop!
      if (t >= 67.5) {
        const fz = evalFreshClusterZ(t);
        for (let i = 0; i < HERO_DEF.length; i++) {
          const hd = HERO_DEF[i];
          const center = [hd.off[0], hd.off[1], fz + hd.off[2]];
          const chunkStates = [];
          const assetChunks = this.assets.heroAsteroids[i].chunks;
          const baseRot = (t - DURATION) * 0.015 * (i % 2 ? 1 : -1);
          const cMat = m4ComposeTRS(center, baseRot * 0.6, baseRot, 0, 1, 1, 1);
          for (let ci = 0; ci < assetChunks.length; ci++) {
            chunkStates.push({ idx: ci, mat: cMat, glow: 0.0 });
          }
          heroAsteroids.push({ id: i, visible: true, chunks: chunkStates, center });
        }
      }

      // Ambient Framing Asteroids (exact periodic wrap -> ZERO jump at t=78 -> t=0!)
      const loopF = evalLoopDistFrac(t);
      const ambientAsteroids = [];
      for (const aa of this.layout.ambient) {
        let z = ((aa.zBase - loopF * 6800) % 6800 + 6800) % 6800 - 1800;
        const m = m4ComposeTRS([aa.x, aa.y, z], aa.rx + t * aa.srx, aa.ry + t * aa.sry, aa.rz, aa.scale, aa.scale, aa.scale);
        ambientAsteroids.push({ proto: aa.proto, mat: m, visible: true });
      }

      // Streaking Debris Chunks & Cosmic Dust Motes (exact periodic wrap!)
      const debris = [];
      const streakFactor = 1.0 + thrustBoost * 3.8;
      for (const d of this.layout.debrisDef) {
        let z = ((d.z0 - loopF * 4200 * 2) % 4200 + 4200) % 4200 - 1200;
        const m = m4ComposeTRS(
          [d.x, d.y, z],
          d.r0[0] + t * d.spin[0], d.r0[1] + t * d.spin[1], d.r0[2] + t * d.spin[2],
          d.scale, d.scale, d.scale
        );
        debris.push({ proto: d.proto, mat: m });
      }
      for (const pt of this.layout.dust) {
        let z = ((pt.z0 - loopF * 4400 * 3) % 4400 + 4400) % 4400 - 1400;
        const stretch = thrustBoost > 0.25 ? (thrustBoost * 95.0 * pt.bright) : 4.0;
        const col = pt.tint > 0.65
          ? [0.65, 0.85, 1.0, pt.bright * (0.28 + thrustBoost * 0.35)]
          : pt.tint > 0.3
            ? [1.0, 0.88, 0.68, pt.bright * (0.22 + thrustBoost * 0.28)]
            : [0.85, 0.90, 0.95, pt.bright * 0.18];
        sprites.push({
          pos: [pt.x, pt.y, z],
          size: pt.size,
          dir: [0, 0, -1],
          stretch,
          col
        });
      }

      // Exterior Orbiting/Escorting Small Craft (Shuttles — 28v long -> 1:40 contrast!)
      const shuttles = [];
      for (let i = 0; i < 8; i++) {
        const ang = t * wLoop * (i % 2 ? 2 : 1) * 1.0 + i * 0.85;
        const ph = (t / DURATION) * Math.PI * 2 + i * 0.785;
        let sp, stgt;
        if (i === 0) {
          // Hero hull-skimmer shuttle: darts right along the split bow & Siege Beam Cannon!
          const u = ((t * 0.095 + 0.15) % 1.0);
          const sz = lerp(-120, 590, u);
          sp = [138 + Math.sin(u * Math.PI) * 58, 34 + Math.sin(u * Math.PI * 2) * 24, sz];
          stgt = [138 + Math.sin((u + 0.02) * Math.PI) * 58, 34 + Math.sin((u + 0.02) * Math.PI * 2) * 24, sz + 22];
        } else if (i === 1) {
          // Departing Hangar Mouth Shuttle — flies straight OUT through open Z=[-108..+48] notch with ample clearance!
          const u = ((t * 0.11 + 0.5) % 1.0);
          sp = [126 + u * 235, -2 + Math.sin(u * Math.PI) * 14, -22 + u * 62];
          stgt = [sp[0] + 24, sp[1] + 2, sp[2] + 8];
        } else if (i === 2) {
          // Returning Hangar Shuttle — enters cleanly through open Z=[-108..+48] notch (zero wing lip clip!)
          const u = ((t * 0.10 + 0.2) % 1.0);
          sp = [360 - u * 234, 4 - Math.sin(u * Math.PI) * 10, 26 - u * 48];
          stgt = [sp[0] - 24, sp[1] - 1, sp[2] - 6];
        } else {
          // Patrol shuttles orbiting cleanly OUTSIDE flagship hull envelope with visible air gap!
          const rx = 278 + (i % 3) * 88;
          const ry = 152 + (i % 2) * 46;
          const rz = 655 + (i % 3) * 115;
          sp = [Math.cos(ph) * rx, Math.sin(ph * 2) * ry, Math.sin(ph) * rz];
          stgt = [Math.cos(ph + 0.05) * rx, Math.sin((ph + 0.05) * 2) * ry, Math.sin(ph + 0.05) * rz];
        }
        const fwd = v3Norm(v3Sub(stgt, sp));
        const right = v3Norm(v3Cross([0, 1, 0], fwd));
        const up = v3Cross(fwd, right);
        const sm = m4FromBasis(sp, right, up, fwd, 1);
        shuttles.push({ mat: sm, pos: sp });
        for (const td of this.assets.shuttle.thrusters) {
          plumes.push({
            isFlagship: false,
            pos: m4TransformPoint(sm, td.pos),
            shipMat: sm,
            radius: td.radius,
            length: td.length,
            boost: thrustBoost * 0.65,
            power: td.power
          });
        }
      }

      // -----------------------------------------------------------------
      // FLAGSHIP PULSE TURRETS (track Hero B1/B2 & fire staggered half-beat salvos!)
      // -----------------------------------------------------------------
      const pulseTurrets = [];
      for (let pi = 0; pi < this.assets.flagship.pulseMounts.length; pi++) {
        const pm = this.assets.flagship.pulseMounts[pi];
        const hoverY = pm.floating ? Math.sin(t * 2.1 + pi) * 3.5 : 0;
        const basePos = m4TransformPoint(fsMat, [pm.pos[0], pm.pos[1] + hoverY, pm.pos[2]]);
        const baseMat = m4ComposeTRS(basePos, 0, fsRot[1], 0, 1, 1, 1);

        const targetAst = heroWorldCenters[(pi % 2 === 0) ? 1 : 2];
        const toTgt = v3Norm(v3Sub(targetAst, basePos));
        const tgtYaw = Math.atan2(toTgt[0], toTgt[2]);
        const tgtPitch = -Math.asin(clamp(toTgt[1], -0.65, 0.65));
        const slew = smoothstep(46.0, 48.2, t) * (1.0 - smoothstep(58.5, 62.0, t));
        // Compute physical recoil kickback along turret firing axis!
        let recoil = 0;
        if (t >= 48.4 && t <= 57.0) {
          for (let shot = 0; shot < 4; shot++) {
            const fireT = 48.6 + pm.phase * 0.9 + shot * 1.45 + (pi % 4) * 0.16;
            const dRec = t - fireT;
            if (dRec >= 0 && dRec < 0.34) recoil = Math.max(recoil, (1.0 - dRec / 0.34) * (1.0 - dRec / 0.34));
          }
        }
        const headPos = v3Sub(basePos, v3Scale(toTgt, recoil * 4.5 * slew));
        const headMat = m4ComposeTRS(headPos, tgtPitch * slew, lerp(fsRot[1], tgtYaw, slew), 0, 1, 1, 1);

        pulseTurrets.push({ floating: pm.floating, baseMat, headMat });

        // Staggered half-beat pulse salvo bolts (short pre-focus glow + every-shot hull illumination!)
        if (t >= 48.2 && t <= 56.8) {
          for (let shot = 0; shot < 4; shot++) {
            const fireT = 48.6 + pm.phase * 0.9 + shot * 1.45 + (pi % 4) * 0.16;
            const dt = t - fireT;
            const dur = 0.85;
            if (dt < -0.26 || dt > dur + 0.35) continue;
            const muzzleW = m4TransformPoint(headMat, [0, 5, 34]);
            const jitter = [(Math.sin(pi * 3 + shot * 7) * 32), (Math.cos(pi * 5 + shot) * 24), (Math.sin(shot * 9) * 26)];
            const hitP = v3Add(targetAst, jitter);

            // Short crisp pre-fire cyan focus gather!
            if (dt < 0) {
              const cu = 1.0 + dt / 0.26;
              sprites.push({ pos: muzzleW, size: 10 + cu * 18, stretch: 0, col: [0.35, 0.90, 1.5, cu * 0.95] });
              continue;
            }
            // Muzzle flash illuminating neighboring hull armor on EVERY shot!
            if (dt < 0.24) {
              const fl = 1.0 - dt / 0.24;
              sprites.push({ pos: muzzleW, size: 34 * fl + 8, stretch: 0, col: [0.45, 0.94, 1.45, fl * 1.4] });
              if (lights.length < 19) {
                lights.push({ pos: muzzleW, radius: 210, col: [0.34, 0.90, 1.9 * fl] });
              }
            }
            // Traveling pulse energy bolt — punchy bright cyan-white core slug with short halo wake!
            if (dt >= 0 && dt <= dur) {
              const u = dt / dur;
              const bPos = v3Lerp(muzzleW, hitP, u);
              const bDir = v3Norm(v3Sub(hitP, muzzleW));
              sprites.push({ pos: bPos, size: 17.0, dir: bDir, stretch: 42, col: [0.55, 0.98, 2.1, 1.25] });
              sprites.push({ pos: bPos, size: 28.0, dir: bDir, stretch: 26, col: [0.18, 0.68, 1.45, 0.62] });
            }
            // Impact flare & drifting dust burst on asteroid edge!
            if (dt > dur && dt < dur + 0.35) {
              const iu = (dt - dur) / 0.35;
              sprites.push({ pos: hitP, size: 24 + iu * 62, stretch: 0, col: [0.65, 0.92, 1.5, (1.0 - iu) * 1.2] });
              smoke.push({ pos: hitP, size: 18 + iu * 58, stretch: 0, col: [0.35, 0.38, 0.44, (1.0 - iu) * 0.45] });
            }
          }
        }
      }

      // -----------------------------------------------------------------
      // CLOSE ESCORT CIWS RAPID-FIRE TRACERS (slew & chew Hero C1/C2!)
      // -----------------------------------------------------------------
      for (let ei = 0; ei < 16; ei++) {
        const es = escorts[ei];
        const tgt = heroWorldCenters[(ei % 2 === 0) ? 3 : 4];
        const slew = smoothstep(48.8, 50.2, t) * (1.0 - smoothstep(58.5, 61.5, t));
        const shouldFire = (ei < 6 && t >= 50.1 && t <= 58.2);
        for (let ci = 0; ci < this.assets.closeEscort.ciwsMounts.length; ci++) {
          const cm = this.assets.closeEscort.ciwsMounts[ci];
          const wp = m4TransformPoint(es.mat, cm.pos);
          const toT = v3Norm(v3Sub(tgt, wp));
          const yaw = Math.atan2(toT[0], toT[2]);
          const pitch = -Math.asin(clamp(toT[1], -0.7, 0.7));
          const ciwsMat = m4ComposeTRS(wp, pitch * slew, yaw * slew, 0, 1, 1, 1);
          es.ciws.push(ciwsMat);
          const ciwsMuzzle = m4TransformPoint(ciwsMat, [0, 4, 16]);

          if (shouldFire && (ci < 4)) {
            // Burst of rapid dotted cyan-white tracers originating cleanly at barrel tips!
            const burstStart = 50.2 + ei * 0.25 + ci * 0.14;
            const lastShotT = burstStart + 12 * 0.36;
            let anyMuzzleFlash = false;
            for (let b = 0; b < 13; b++) {
              const bt = burstStart + b * 0.36;
              const dt = t - bt;
              const dur = 0.65;
              if (dt < 0 || dt > dur + 0.18) continue;
              const j = [Math.sin(b * 4 + ei) * 20, Math.cos(b * 7 + ci) * 18, Math.sin(b * 3) * 16];
              const hitP = v3Add(tgt, j);
              if (dt < 0.11) {
                sprites.push({ pos: ciwsMuzzle, size: 12.5, stretch: 0, col: [0.88, 0.97, 1.45, 1.15] });
                anyMuzzleFlash = true;
              }
              if (dt >= 0 && dt <= dur) {
                const u = dt / dur;
                const p = v3Lerp(ciwsMuzzle, hitP, u);
                const d = v3Norm(v3Sub(hitP, ciwsMuzzle));
                sprites.push({ pos: p, size: 3.4, dir: d, stretch: 52, col: [0.75, 0.95, 1.6, 1.05] });
              }
              if (dt > dur && dt < dur + 0.18) {
                const iu = (dt - dur) / 0.18;
                sprites.push({ pos: hitP, size: 12 + iu * 22, stretch: 0, col: [1.0, 0.85, 0.55, (1.0 - iu) * 1.1] });
              }
            }
            if (anyMuzzleFlash && ei < 2 && ci === 0 && lights.length < 19) {
              lights.push({ pos: ciwsMuzzle, radius: 130, col: [0.55, 0.88, 1.35] });
            }
            // Per-turret cooling barrel ember starts right as its own final burst ends (while last tracers still fly!)
            const dtCool = t - lastShotT;
            if (dtCool > 0.12 && dtCool < 1.55) {
              const cool = 1.0 - (dtCool - 0.12) / 1.43;
              sprites.push({ pos: ciwsMuzzle, size: 6.5 * cool + 2, stretch: 0, col: [0.95, 0.62, 0.25, cool * 0.58] });
            }
          }
        }
      }

      // -----------------------------------------------------------------
      // FLAGSHIP SIEGE BEAM CANNON (continuous amber lance + shock rings!)
      // -----------------------------------------------------------------
      let beam = null;
      const shockRings = [];
      function pushShockRing(center, normal, rad, thick, col) {
        const upR = Math.abs(normal[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
        const rx = v3Norm(v3Cross(upR, normal));
        const ry = v3Cross(normal, rx);
        const segs = 36;
        for (let i = 0; i < segs; i++) {
          const a0 = (i / segs) * Math.PI * 2;
          const a1 = ((i + 1) / segs) * Math.PI * 2;
          const pA = [
            center[0] + (rx[0] * Math.cos(a0) + ry[0] * Math.sin(a0)) * rad,
            center[1] + (rx[1] * Math.cos(a0) + ry[1] * Math.sin(a0)) * rad,
            center[2] + (rx[2] * Math.cos(a0) + ry[2] * Math.sin(a0)) * rad
          ];
          const pB = [
            center[0] + (rx[0] * Math.cos(a1) + ry[0] * Math.sin(a1)) * rad,
            center[1] + (rx[1] * Math.cos(a1) + ry[1] * Math.sin(a1)) * rad,
            center[2] + (rx[2] * Math.cos(a1) + ry[2] * Math.sin(a1)) * rad
          ];
          shockRings.push({ p0: pA, p1: pB, c0: col, c1: col });
        }
      }

      const muzzlePos = m4TransformPoint(fsMat, this.assets.flagship.beamMuzzle);
      const beamTarget = heroWorldCenters[0];
      const beamDirN = v3Norm(v3Sub(beamTarget, muzzlePos));
      // Sequential bow jaw coil-vent ignition surge marching aft -> muzzle during beam charge (45.05..46.65s)!
      if (t >= 45.0 && t <= 52.3) {
        const ventZs = [286, 330, 374, 418, 462];
        const fireHold = 1.0 - smoothstep(51.4, 52.3, t);
        const surgeProg = clamp((t - 45.05) / 1.35, 0, 1);
        for (let si = 0; si < ventZs.length; si++) {
          const vz = ventZs[si];
          const tBow = (vz - 165) / 394;
          const outX = Math.round(138 - 84 * Math.pow(tBow, 1.25)) + 3;
          const vy = Math.round(14 - 8 * tBow) + 7;
          const segLit = smoothstep(45.05 + si * 0.22, 45.32 + si * 0.22, t) * fireHold;
          const segPeak = Math.exp(-Math.pow((t - (45.28 + si * 0.22)) / 0.22, 2)) * fireHold;
          if (segLit > 0.02) {
            const sSize = 15 + segLit * 10 + segPeak * 18;
            const sAlpha = segLit * 0.44 + segPeak * 0.56;
            sprites.push({ pos: m4TransformPoint(fsMat, [outX, vy, vz]), size: sSize, stretch: 0, col: [2.2, 1.42, 0.45, sAlpha] });
            sprites.push({ pos: m4TransformPoint(fsMat, [-outX, vy, vz]), size: sSize, stretch: 0, col: [2.2, 1.42, 0.45, sAlpha] });
            // Inner spine accelerator trench glint echoing the outer coil surge
            sprites.push({ pos: m4TransformPoint(fsMat, [0, 26, vz]), size: sSize * 0.85, stretch: 0, col: [2.3, 1.65, 0.72, sAlpha * 0.85] });
          }
        }
        // Traveling golden light racing forward across stepped ivory bow plates during charge-up!
        if (t < 46.65 && lights.length < 19) {
          const lz = lerp(286, 512, surgeProg);
          const ltBow = (lz - 165) / 394;
          const lOutX = Math.round(138 - 84 * Math.pow(ltBow, 1.25)) + 26;
          lights.push({ pos: m4TransformPoint(fsMat, [lOutX, 26, lz]), radius: 240, col: [2.6, 1.55, 0.42] });
        }
      }
      if (beamCharge > 0.01) {
        // Blazing converging muzzle plasma orb VISIBLE clearly ahead of bow jaws!
        const chargeOrb = m4TransformPoint(fsMat, [0, 0, 540]);
        sprites.push({ pos: chargeOrb, size: 84 * beamCharge + 28, stretch: 0, col: [2.2, 1.48, 0.52, beamCharge * 1.42] });
        sprites.push({ pos: chargeOrb, size: 185 * beamCharge, stretch: 0, col: [1.5, 0.72, 0.16, beamCharge * 0.62] });
        lights.push({ pos: chargeOrb, radius: 560, col: [3.2 * beamCharge, 1.85 * beamCharge, 0.52 * beamCharge] });
        // Contracting energy charge rings pulling inward onto muzzle!
        if (t >= 45.3 && t < 46.65) {
          for (let ri = 0; ri < 2; ri++) {
            const cu = ((t - 45.3) * 1.4 + ri * 0.5) % 1.0;
            const rRad = lerp(115, 18, cu);
            const rPos = m4TransformPoint(fsMat, [0, 0, lerp(485, 530, cu)]);
            pushShockRing(rPos, beamDirN, rRad, 2, [1.8, 1.15, 0.35, Math.sin(cu * Math.PI) * 0.85]);
          }
        }
      }
      if (beamFire > 0.01) {
        // Real muzzle disconnect phase (51.65 -> 52.55s): beam tail breaks cleanly away from bow muzzle and races forward!
        const disconnectU = smoothstep(51.65, 52.55, t);
        const beamP0 = v3Lerp(muzzlePos, beamTarget, disconnectU * 0.88);
        beam = { p0: beamP0, p1: beamTarget, radius: 13.5 * beamFire + 1.8 * (1 - disconnectU), intensity: beamFire };
        if (disconnectU > 0.02 && disconnectU < 0.95) {
          // Cooling muzzle embers dissipating right where the lance snapped off!
          const mFade = 1.0 - disconnectU;
          sprites.push({ pos: muzzlePos, size: 42 * mFade + 10, stretch: 0, col: [1.8, 1.05, 0.30, mFade * 0.85] });
        }
        // Expanding muzzle firing shockwave rings!
        if (t >= 46.55 && t <= 48.2) {
          const mu = (t - 46.55) / 1.65;
          pushShockRing(m4TransformPoint(fsMat, [0, 0, 536 + mu * 90]), beamDirN, 26 + mu * 145, 2, [2.0, 1.35, 0.52, (1 - mu) * 0.85]);
        }
        // Expanding impact shockwave ring when Hero A splits!
        if (t >= 47.65 && t <= 49.6) {
          const iu = (t - 47.65) / 1.95;
          pushShockRing(beamTarget, beamDirN, 38 + iu * 220, 2, [2.2, 1.25, 0.38, (1 - iu) * 0.9]);
          pushShockRing(beamTarget, [0, 1, 0], 30 + iu * 185, 2, [1.8, 0.95, 0.25, (1 - iu) * 0.65]);
        }
        // Blinding impact crater glow, sparks & expanding dust around slicing chasm!
        const impactR = 115 * beamFire + 30;
        sprites.push({ pos: beamTarget, size: impactR, stretch: 0, col: [2.2, 1.45, 0.58, beamFire * 1.25] });
        sprites.push({ pos: beamTarget, size: impactR * 1.9, stretch: 0, col: [1.4, 0.58, 0.14, beamFire * 0.45] });
        lights.push({ pos: beamTarget, radius: 640, col: [3.2 * beamFire, 1.6 * beamFire, 0.45 * beamFire] });

        for (let k = 0; k < 24; k++) {
          const spAng = k * 2.399 + t * 2.8;
          const spElev = Math.sin(k * 1.7 + t * 3.1) * 0.9;
          const spDist = ((t * 95 + k * 27) % 160);
          const dir = v3Norm([Math.cos(spAng) * Math.cos(spElev), Math.sin(spElev), Math.sin(spAng) * Math.cos(spElev) - 0.5]);
          sprites.push({
            pos: v3Add(beamTarget, v3Scale(dir, spDist)),
            size: 5.5,
            dir,
            stretch: 28,
            col: [1.9, 1.15, 0.35, (1.0 - spDist / 160) * beamFire]
          });
        }
        // Soft tinted rock vapor billows expanding along fault plane
        for (let k = 0; k < 8; k++) {
          const a = k * 0.8 + 0.3;
          const r = 45 + (t - 46.6) * 18 + (k % 3) * 16;
          smoke.push({
            pos: [beamTarget[0] + Math.cos(a) * r, beamTarget[1] + Math.sin(a) * r * 0.7, beamTarget[2] + (k - 4) * 12],
            size: 62 + (t - 46.6) * 14,
            stretch: 0,
            col: [0.46, 0.36, 0.28, beamFire * 0.34]
          });
        }
      }

      // -----------------------------------------------------------------
      // FORWARD ESCORT ARCED VOXEL MISSILES & PERSISTENT VAPOR TRAILS!
      // -----------------------------------------------------------------
      const missiles = [];
      const targetD = heroWorldCenters[5];
      for (let mi = 0; mi < this.layout.missileSalv.length; mi++) {
        const ms = this.layout.missileSalv[mi];
        if (t < ms.launchT || t > ms.impactT + 3.2) continue;

        const ship = escorts[ms.shipIdx];
        const cellLocal = this.assets.forwardEscort.missileCells[ms.cellIdx].pos;
        const p0 = m4TransformPoint(ship.mat, cellLocal);
        const p3 = v3Add(targetD, ms.targetOff);
        const p1 = [p0[0] + ms.arcSide * 0.45, p0[1] + ms.arcLift * 0.72, p0[2] + 220];
        const p2 = [p3[0] + ms.arcSide * 0.55, p3[1] + ms.arcLift * 0.35, p3[2] - 240];

        const u = clamp((t - ms.launchT) / (ms.impactT - ms.launchT), 0, 1);
        // Gentle cold-eject -> booster acceleration ramp along curved arc!
        const uPos = lerp(u, u * u, 0.34);
        const ignite = smoothstep(0.04, 0.13, u);
        const fadeAfter = t > ms.impactT ? clamp(1.0 - (t - ms.impactT) / 3.2, 0, 1) : 1.0;

        if (t <= ms.impactT) {
          const mp = bezier3(p0, p1, p2, p3, uPos);
          const mtan = bezier3Tan(p0, p1, p2, p3, uPos);
          const mr = v3Norm(v3Cross([0, 1, 0], mtan));
          const mu = v3Cross(mtan, mr);
          missiles.push({ mat: m4FromBasis(mp, mr, mu, mtan, 1.0) }); // strict 1.0 shared voxel grid!
          // Booster ignites cleanly AFTER clearing the launch cell!
          if (ignite > 0.02) {
            const flashPop = 1.0 + 0.55 * Math.exp(-Math.pow((u - 0.11) / 0.04, 2));
            sprites.push({ pos: v3Sub(mp, v3Scale(mtan, 11)), size: (15 * flashPop + 2) * ignite, stretch: 0, col: [1.85, 1.18, 0.42, 1.12 * ignite] });
          }
        }

        // Curved persistent luminous trail ribbon (starts cleanly at ignition point, widens as it cools!)
        const uIgnStart = 0.03;
        if (uPos > uIgnStart + 0.004) {
          const trailPts = [];
          const samples = 32;
          const uTail = Math.max(uIgnStart, uPos - 0.52);
          for (let s = 0; s <= samples; s++) {
            const su = lerp(uTail, uPos, s / samples);
            const frac = s / samples;
            trailPts.push({
              pos: bezier3(p0, p1, p2, p3, su),
              w: lerp(14.0, 2.8, frac) * (0.65 + 0.35 * fadeAfter),
              col: [
                lerp(0.28, 1.55, frac),
                lerp(0.45, 0.92, frac),
                lerp(0.75, 0.36, frac),
                frac * 0.72 * fadeAfter * ignite
              ]
            });
          }
          trails.push({ points: trailPts });
        }

        // Delayed impact flash bursts along Hero Asteroid D!
        if (t > ms.impactT && t < ms.impactT + 0.85) {
          const iu = (t - ms.impactT) / 0.85;
          const ip = v3Add(targetD, ms.targetOff);
          sprites.push({ pos: ip, size: 32 + iu * 96, stretch: 0, col: [2.1, 1.18, 0.35, (1.0 - iu) * 1.15] });
          smoke.push({ pos: ip, size: 28 + iu * 82, stretch: 0, col: [0.42, 0.34, 0.28, (1.0 - iu) * 0.48] });
          if (lights.length < 19 && mi % 3 === 0) {
            lights.push({ pos: ip, radius: 420, col: [2.6 * (1 - iu), 1.2 * (1 - iu), 0.3 * (1 - iu)] });
          }
        }
      }

      // Hero D delayed catastrophic rupture flare + expanding shockwave ring (58.15s)!
      if (t >= 58.0 && t <= 61.8) {
        const ru = (t - 58.0) / 3.8;
        const flare = Math.exp(-ru * 3.8);
        sprites.push({ pos: targetD, size: 120 + ru * 240, stretch: 0, col: [2.3, 1.32, 0.45, flare * 1.2] });
        smoke.push({ pos: targetD, size: 95 + ru * 230, stretch: 0, col: [0.36, 0.32, 0.30, (1.0 - ru) * 0.46] });
        if (ru < 0.65) {
          const su = ru / 0.65;
          pushShockRing(targetD, v3Norm([0.3, 0.6, 0.7]), 40 + su * 245, 2, [2.2, 1.25, 0.42, (1 - su) * 0.85]);
        }
        if (lights.length < 20) {
          lights.push({ pos: targetD, radius: 720, col: [3.4 * flare, 1.6 * flare, 0.42 * flare] });
        }
      }

      // -----------------------------------------------------------------
      // CAMERA RIGS FOR ALL 6 ACTS (78.0s Seamless Cinematic Narrative!)
      // -----------------------------------------------------------------
      let cam;
      if (mode === 'exterior') {
        if (t < 19.4) {
          // ACT 1 + 2A (0.0 -> 19.4s): Continuous breathtaking scale reveal & hull skim!
          // Seamless loop endpoint at t=0.0 matching t=78.0 EXACTLY!
          const posKeys = [
            { t: 0.0,  v: LOOP_CAM_POS, outT: LOOP_CAM_POS_TAN },
            { t: 4.5,  v: [980, 165, -420] },
            { t: 8.8,  v: [640, -108, 150] },    // dives cleanly under starboard flank & ventral ribs!
            { t: 13.0, v: [1220, 380, 840] },    // pulls boldly high-wide revealing colossal armada + bow cleanly!
            { t: 14.1, v: [905, 455, 710] },     // climbs cleanly above forward#12 (y=258) at chunk boundary!
            { t: 14.8, v: [680, 390, 610] },     // glides cleanly OVER vanguard escort wing — zero flagship blocking!
            { t: 16.4, v: [395, 162, 460] },     // swoops high over sunlit bow jaws revealing Siege Beam Cannon!
            { t: 19.4, v: [255, 8, -28] }        // glides straight into carved open starboard Hangar Bay Mouth!
          ];
          const tgtKeys = [
            { t: 0.0,  v: LOOP_CAM_TGT, outT: LOOP_CAM_TGT_TAN },
            { t: 4.5,  v: [40, 12, 40] },
            { t: 8.8,  v: [0, 8, 180] },
            { t: 13.0, v: [0, 10, 40] },
            { t: 16.4, v: [0, 14, 410] },
            { t: 19.4, v: [82, -2, 8] }           // turns subtly forward (+Z) matching interior hangar lane direction!
          ];
          const fovKeys = [
            { t: 0.0, v: LOOP_CAM_FOV },
            { t: 8.8, v: 0.94 },
            { t: 13.0, v: 0.84 },
            { t: 19.4, v: 0.90 }
          ];
          cam = {
            pos: evalTrack(posKeys, t),
            target: evalTrack(tgtKeys, t),
            up: [0, 1, 0],
            fov: evalScalarTrack(fovKeys, t),
            near: 2.0, far: 22000
          };
        } else if (t >= 45.0 && t < 66.0) {
          // ACT 5 (45.0 -> 66.0s): Full Four-Weapon Combat Choreography!
          const posKeys = [
            { t: 45.0, v: [260, 76, 180] },      // Burst match straight out beside glowing bow jaws!
            { t: 48.2, v: [495, 125, 375] },     // Clean corridor between close#2 & forward#16 (zero graze!)
            { t: 51.8, v: [565, 175, 510] },     // Clean open view catching Pulse salvos & CIWS!
            { t: 55.2, v: [860, 210, 420] },     // Frames outstretched Forward Escort missile wings launching!
            { t: 59.0, v: [760, 168, 690] },     // Follows missile arcs into Hero D delayed massive rupture!
            { t: 66.0, v: [1220, 290, 160] }     // Smooth wide pullback flowing seamlessly into Shield Cascade!
          ];
          const tgtKeys = [
            { t: 45.0, v: [0, 12, 820] },
            { t: 48.2, v: [-15, 22, 920] },
            { t: 51.8, v: [20, 20, 980] },
            { t: 55.2, v: [140, -10, 1140] },
            { t: 59.0, v: [95, -22, 1340] },
            { t: 66.0, v: [40, 20, 340] }
          ];
          cam = {
            pos: evalTrack(posKeys, t),
            target: evalTrack(tgtKeys, t),
            up: [0, 1, 0],
            fov: evalScalarTrack([{ t: 45.0, v: 0.90 }, { t: 52.0, v: 0.88 }, { t: 66.0, v: 0.84 }], t),
            near: 2.0, far: 22000
          };
        } else {
          // ACT 6 (66.0 -> 78.0s): Shield Cascade & Boosted Acceleration converging EXACTLY to t=0.0!
          const posKeys = [
            { t: 66.0, v: [1220, 290, 160] },
            { t: 70.5, v: [1520, 390, -340] },
            { t: 74.5, v: [1490, 360, -820] },
            { t: 78.0, v: LOOP_CAM_POS, inT: LOOP_CAM_POS_TAN }
          ];
          const tgtKeys = [
            { t: 66.0, v: [40, 20, 340] },
            { t: 70.5, v: [10, 18, 80] },
            { t: 74.5, v: [10, 16, 95] },
            { t: 78.0, v: LOOP_CAM_TGT, inT: LOOP_CAM_TGT_TAN }
          ];
          cam = {
            pos: evalTrack(posKeys, t),
            target: evalTrack(tgtKeys, t),
            up: [0, 1, 0],
            fov: evalScalarTrack([{ t: 66.0, v: 0.84 }, { t: 72.5, v: 0.90 }, { t: 78.0, v: LOOP_CAM_FOV }], t),
            near: 2.0, far: 22000
          };
        }
      }

      // Interior Scene Evaluations!
      let interiorEnv = null;
      let windowExtCam = null;
      let hangarShuttles = null, hangarArms = null, hangarPlumes = null;
      let holoLines = null, holoMat = null;
      let atriumCoreMat = null, atriumRingMats = null;
      let corridorSlugs = null, corridorJaws = null;
      const interiorSprites = [];

      if (mode === 'hangar') {
        const u = (t - 19.4) / 6.6;
        cam = {
          pos: [lerp(14, 11, smoothstep(0, 1, u)), lerp(20, 16, u), lerp(-162, 118, u)],
          target: [lerp(-2, 0, u), lerp(11, 14, u), lerp(110, 260, u)],
          up: [0, 1, 0],
          fov: 1.00,
          near: 0.8, far: 1200
        };
        windowExtCam = {
          pos: [120, 95, -240],
          target: [-40, 62, 1500],
          up: [0, 1, 0],
          fov: 0.95,
          near: 2.0, far: 20000
        };
        // 12 Docking bay parked shuttles + 1 hero departing shuttle + 1 returning shuttle!
        hangarShuttles = [];
        hangarPlumes = [];
        for (const bp of this.assets.hangar.bayPositions) {
          hangarShuttles.push({
            mat: m4ComposeTRS(bp.pos, 0, bp.rotY, 0, 1, 1, 1)
          });
        }
        // Hero departing shuttle zooming right down center lane toward cosmic exit!
        const hzDep = lerp(-125, 225, smoothstep(0.02, 0.96, u));
        const hyDep = lerp(9, 17, u) + Math.sin(u * 5.0) * 1.4;
        const depMat = m4ComposeTRS([-3, hyDep, hzDep], -0.02, 0, Math.sin(u * 3) * 0.06, 1, 1, 1);
        hangarShuttles.push({ mat: depMat });
        for (const td of this.assets.shuttle.thrusters) {
          hangarPlumes.push({
            pos: m4TransformPoint(depMat, td.pos),
            shipMat: depMat,
            radius: td.radius,
            length: td.length * 1.4,
            boost: 0.45,
            power: 0.85
          });
        }
        // Returning shuttle entering from cosmic mouth on starboard lane!
        const retMat = m4ComposeTRS([21, 14, lerp(198, 22, u)], 0, Math.PI, 0.08, 1, 1, 1);
        hangarShuttles.push({ mat: retMat });

        // Abstract geometric maintenance gantry arms sliding slowly!
        hangarArms = [];
        for (let i = 0; i < 6; i++) {
          const az = -142 + i * 56;
          hangarArms.push(m4ComposeTRS([38, 24 + Math.sin(t * 0.8 + i) * 3, az], 0, -Math.PI * 0.5 + Math.sin(t * 0.6 + i) * 0.22, 0, 1));
          hangarArms.push(m4ComposeTRS([-38, 24 + Math.cos(t * 0.8 + i) * 3, az], 0, Math.PI * 0.5 - Math.cos(t * 0.6 + i) * 0.22, 0, 1));
        }

        // Subtle volumetric overhead skylight shafts descending from ceiling louver bays onto flight deck!
        for (let sb = 0; sb < 6; sb++) {
          const sz = -142 + sb * 56;
          for (const sx of [-22, 22]) {
            interiorSprites.push({
              pos: [sx, 31, sz],
              size: 20,
              dir: [sx < 0 ? 0.14 : -0.14, -1, 0],
              stretch: 48,
              col: [0.95, 0.86, 0.68, 0.085]
            });
          }
        }
        // Subtle atmospheric light motes floating inside hangar shafts
        for (let i = 0; i < 65; i++) {
          interiorSprites.push({
            pos: [Math.sin(i * 4.1) * 42, ((i * 7.3) % 48) + 4, ((i * 19.7 - t * 14) % 360 + 360) % 360 - 180],
            size: 1.4,
            stretch: 0,
            col: [1.0, 0.82, 0.52, 0.26]
          });
        }

        interiorEnv = {
          keyDir: v3Norm([0.25, 0.65, 0.72]),
          keyColor: [1.05, 0.96, 0.82],
          fillDir: v3Norm([-0.3, -0.4, -0.8]),
          fillColor: [0.35, 0.48, 0.72],
          ambTop: [0.18, 0.22, 0.30],
          ambBot: [0.10, 0.08, 0.07],
          rimColor: [0.42, 0.72, 1.0],
          fogColor: [0.025, 0.036, 0.056],
          fogDensity: 0.0022,
          ambientBoost: 1.25,
          exposureScale: 1.05,
          amberBoost: 1.15,
          cyanBoost: 1.1,
          time: t,
          clearColor: [0.015, 0.02, 0.035],
          lights: [
            { pos: [0, 32, -80], radius: 190, col: [1.1, 0.78, 0.42] },
            { pos: [0, 32, 30],  radius: 190, col: [1.1, 0.78, 0.42] },
            { pos: [0, 28, 150], radius: 220, col: [0.45, 0.88, 1.25] },
            { pos: [-3, hyDep, hzDep - 14], radius: 75, col: [0.45, 1.05, 1.6] }
          ]
        };
      } else if (mode === 'bridge') {
        const u = (t - 26.0) / 6.0;
        cam = {
          pos: evalTrack([
            { t: 0.0, v: [-22, 19, -44] },
            { t: 0.5, v: [-18, 16, -12] },
            { t: 1.0, v: [22, 22, -6] }
          ], u),
          target: evalTrack([
            { t: 0.0, v: [2, 14, 48] },
            { t: 0.5, v: [4, 15, 62] },
            { t: 1.0, v: [-4, 14, 52] }
          ], u),
          up: [0, 1, 0],
          fov: 0.96,
          near: 0.6, far: 900
        };
        windowExtCam = {
          pos: [0, 120, -240],
          target: [0, 80, 1600],
          up: [0, 1, 0],
          fov: 0.98,
          near: 2.0, far: 22000
        };
        holoMat = m4ComposeTRS([0, 17 + Math.sin(t * 1.4) * 0.4, 14], 0, (t - 26.0) * 0.28, 0, 1, 1, 1);
        holoLines = buildHoloLines(t, { escorts, clusterZ });
        // Soft volumetric cyan holo-projector cone + glowing 3D fleet node sprites inside Command Dais hologram!
        interiorSprites.push({
          pos: [0, 12, 14],
          size: 20,
          dir: [0, 1, 0],
          stretch: 16,
          col: [0.22, 0.86, 1.15, 0.14]
        });
        const holoRotY = (t - 26.0) * 0.28;
        const hCos = Math.cos(holoRotY), hSin = Math.sin(holoRotY);
        const hBaseY = 17 + Math.sin(t * 1.4) * 0.4;
        // Central glowing flagship holo-core marker
        interiorSprites.push({ pos: [0, hBaseY, 14], size: 2.8, stretch: 0, col: [1.5, 0.95, 0.35, 0.88] });
        for (let hi = 0; hi < escorts.length; hi += 2) {
          const es = escorts[hi];
          const lx = es.pos[0] * 0.0082;
          const ly = es.pos[1] * 0.0082 * 0.9;
          const lz = es.pos[2] * 0.0082;
          const rx = lx * hCos + lz * hSin;
          const rz = -lx * hSin + lz * hCos;
          interiorSprites.push({
            pos: [rx, hBaseY + ly, 14 + rz],
            size: es.type === 'close' ? 1.15 : 1.0,
            stretch: 0,
            col: es.type === 'close' ? [0.35, 1.05, 1.45, 0.85] : [1.4, 0.88, 0.32, 0.78]
          });
        }
        for (let i = 0; i < 42; i++) {
          interiorSprites.push({
            pos: [Math.sin(i * 3.7) * 52, 6 + (i * 5.1) % 36, Math.cos(i * 2.3) * 44],
            size: 0.95,
            stretch: 0,
            col: [0.35, 0.88, 1.0, 0.24]
          });
        }
        interiorEnv = {
          keyDir: v3Norm([0.35, 0.48, 0.80]),
          keyColor: [1.15, 1.0, 0.84],
          fillDir: v3Norm([0.0, 0.3, -0.9]),
          fillColor: [0.22, 0.42, 0.68],
          ambTop: [0.14, 0.20, 0.28],
          ambBot: [0.06, 0.08, 0.12],
          rimColor: [0.38, 0.82, 1.0],
          fogColor: [0.015, 0.025, 0.045],
          fogDensity: 0.0028,
          ambientBoost: 1.32,
          exposureScale: 1.08,
          amberBoost: 1.1,
          cyanBoost: 1.06,
          time: t,
          clearColor: [0.012, 0.018, 0.032],
          lights: [
            { pos: [0, 18, 14],  radius: 85,  col: [0.32, 0.92, 1.35] },
            { pos: [0, 8, 14],   radius: 65,  col: [1.15, 0.72, 0.28] },
            { pos: [34, 16, 12], radius: 55,  col: [0.35, 0.82, 1.1] },
            { pos: [-34, 16, 12],radius: 55,  col: [1.1, 0.68, 0.28] },
            { pos: [0, 32, 52],  radius: 120, col: [0.85, 0.88, 0.95] }
          ]
        };
      } else if (mode === 'atrium') {
        const u = (t - 32.0) / 6.0;
        const camAng = lerp(-0.55, 1.35, u);
        const camR = lerp(89, 93, Math.sin(u * Math.PI));
        const camY = lerp(-56, 62, smootherstep(0.0, 1.0, u));
        cam = {
          pos: [Math.sin(camAng) * camR, camY, Math.cos(camAng) * camR],
          target: [0, lerp(-12, 10, u), 0],
          up: [0, 1, 0],
          fov: 1.12,
          near: 0.8, far: 900
        };
        const breath = 0.88 + 0.24 * (Math.sin(t * 2.4) * 0.5 + 0.5);
        atriumCoreMat = m4Identity();
        atriumRingMats = this.assets.atrium.rings.map((rg, i) =>
          m4ComposeTRS([0, 0, 0], rg.tiltX + Math.sin(t * 0.35 + i) * 0.14, t * rg.speed, rg.tiltZ, 1, 1, 1)
        );
        // Flowing golden energy pulses racing OUTWARD along the 8 colossal radial bridge-struts!
        const strutYs = [-66, -18, 30, 74];
        for (let si = 0; si < strutYs.length; si++) {
          const sy = strutYs[si];
          const phaseAng = (si % 2) * (Math.PI / 4);
          for (let k = 0; k < 4; k++) {
            const a = phaseAng + k * (Math.PI / 2);
            const sx = Math.sin(a), sz = Math.cos(a);
            const u = ((t * 0.55 + si * 0.25 + k * 0.13) % 1.0);
            const r = lerp(42, 114, u);
            interiorSprites.push({
              pos: [sx * r, sy + 5.5, sz * r],
              size: 6.5,
              dir: [sx, 0, sz],
              stretch: 24,
              col: [1.8, 1.15, 0.35, Math.sin(u * Math.PI) * 0.68]
            });
          }
        }
        for (let i = 0; i < 85; i++) {
          const a = i * 2.399 + t * 0.25;
          const r = 22 + (i % 5) * 7;
          const y = ((i * 6.7 + t * 22) % 220) - 110;
          interiorSprites.push({
            pos: [Math.cos(a) * r, y, Math.sin(a) * r],
            size: 1.15 + (i % 3) * 0.45,
            dir: [0, 1, 0],
            stretch: 6.5,
            col: [1.35, 0.86, 0.28, 0.42]
          });
        }
        interiorEnv = {
          keyDir: v3Norm([0.3, 0.8, 0.4]),
          keyColor: [0.35, 0.42, 0.58],
          fillDir: v3Norm([-0.4, -0.7, -0.3]),
          fillColor: [0.22, 0.28, 0.44],
          ambTop: [0.10, 0.12, 0.18],
          ambBot: [0.08, 0.06, 0.05],
          rimColor: [1.0, 0.65, 0.28],
          fogColor: [0.032, 0.022, 0.018],
          fogDensity: 0.0024,
          ambientBoost: 1.25,
          exposureScale: 0.96,
          amberBoost: 0.86 * breath,
          cyanBoost: 1.08,
          time: t,
          clearColor: [0.018, 0.014, 0.016],
          lights: [
            { pos: [0, 0, 0],    radius: 260, col: [1.95 * breath, 1.15 * breath, 0.34 * breath] },
            { pos: [0, 58, 0],   radius: 200, col: [1.45 * breath, 0.78 * breath, 0.24 * breath] },
            { pos: [0, -58, 0],  radius: 200, col: [1.45 * breath, 0.78 * breath, 0.24 * breath] },
            { pos: [65, 18, 65], radius: 130, col: [0.32, 0.72, 1.1] }
          ]
        };
      } else if (mode === 'corridor') {
        const u = (t - 38.0) / 7.0;
        cam = {
          pos: [Math.sin(u * Math.PI * 1.5) * 6.0, lerp(13.5, 12.0, u), lerp(-136, 134, smootherstep(0, 1, u))],
          target: [0, -1, 220],
          up: [0, 1, 0],
          fov: lerp(1.04, 1.10, smoothstep(0.65, 1.0, u)),
          near: 0.8, far: 900
        };
        // Animated batches of glowing voxel energy slugs racing forward down the accelerator canyon!
        corridorSlugs = [];
        const lightsC = [
          { pos: [0, 0, 168], radius: 240, col: [2.2, 1.25, 0.38] }
        ];
        for (let b = 0; b < 5; b++) {
          const sz = (((t * 48) + b * 74) % 340) - 165;
          corridorSlugs.push(m4ComposeTRS([0, 0, sz], 0, 0, 0, 1, 1, 1));
          if (lightsC.length < 7) {
            lightsC.push({ pos: [0, 0, sz], radius: 120, col: [1.35, 0.78, 0.22] });
          }
        }
        // Abstract articulated clamp jaws opening/closing rhythmically along rails!
        corridorJaws = [];
        for (let j = 0; j < 6; j++) {
          const jz = -126 + j * 50;
          const phase = Math.sin(t * 2.5 - j * 0.9) * 0.5 + 0.5;
          const ox = lerp(12.5, 22.0, phase);
          corridorJaws.push(m4ComposeTRS([ox, 0, jz], 0, 0, 0, 1, 1, 1));
          corridorJaws.push(m4ComposeTRS([-ox, 0, jz], 0, Math.PI, 0, 1, 1, 1));
        }
        // Subtle synchronized capacitor-to-rail energy feed pulses along clamping jaws!
        for (let j = 0; j < 6; j++) {
          const jz = -126 + j * 50;
          const phase = Math.sin(t * 2.5 - j * 0.9) * 0.5 + 0.5;
          const feed = (1.0 - phase) * 0.58;
          if (feed > 0.08) {
            interiorSprites.push({ pos: [17, 0, jz], size: 5.5, dir: [-1, 0, 0], stretch: 16, col: [0.35, 0.92, 1.35, feed] });
            interiorSprites.push({ pos: [-17, 0, jz], size: 5.5, dir: [1, 0, 0], stretch: 16, col: [0.35, 0.92, 1.35, feed] });
          }
        }
        for (let i = 0; i < 60; i++) {
          interiorSprites.push({
            pos: [Math.sin(i * 2.9) * 20, Math.cos(i * 4.1) * 18, (((i * 23 + t * 88) % 340) - 165)],
            size: 1.5,
            dir: [0, 0, 1],
            stretch: 28,
            col: [1.4, 0.92, 0.34, 0.5]
          });
        }
        interiorEnv = {
          keyDir: v3Norm([0.0, 0.3, 0.95]),
          keyColor: [1.35, 0.85, 0.36],
          fillDir: v3Norm([0.0, -0.5, -0.85]),
          fillColor: [0.22, 0.36, 0.62],
          ambTop: [0.10, 0.12, 0.18],
          ambBot: [0.09, 0.07, 0.06],
          rimColor: [1.0, 0.68, 0.28],
          fogColor: [0.036, 0.022, 0.016],
          fogDensity: 0.0032,
          ambientBoost: 1.20,
          exposureScale: 0.98,
          amberBoost: 1.02 + u * 0.36,
          cyanBoost: 1.08,
          time: t,
          clearColor: [0.02, 0.014, 0.016],
          lights: lightsC
        };
      }

      // Exterior global cinematic lighting (warm golden key starlight + cool cobalt nebula fill!)
      const env = {
        keyDir: v3Norm([0.62, 0.42, 0.66]),
        keyColor: [2.25, 1.98, 1.66],
        fillDir: v3Norm([-0.68, -0.25, -0.68]),
        fillColor: [0.34, 0.54, 0.86],
        ambTop: [0.14, 0.20, 0.30],
        ambBot: [0.06, 0.08, 0.14],
        rimColor: [0.46, 0.78, 1.15],
        fogColor: [0.016, 0.024, 0.044],
        fogDensity: 0.00022,
        ambientBoost: 1.28,
        exposureScale: 1.0,
        time: t,
        lights
      };

      return {
        t,
        mode,
        distance,
        thrustBoost,
        amberBoost,
        clusterZ,
        cam,
        env,
        interiorEnv,
        windowExtCam,
        shadowFocus: (t >= 45 && t < 66) ? [0, 0, 520] : [0, 0, 40],
        shadowRadius: (t >= 45 && t < 66) ? 1150 : 880,
        flagship,
        escorts,
        pulseTurrets,
        shuttles,
        missiles,
        plumes,
        heroAsteroids,
        ambientAsteroids,
        debris,
        beam,
        shockRings,
        trails,
        smoke,
        sprites,
        holoLines,
        holoMat,
        hangarShuttles,
        hangarArms,
        hangarPlumes,
        atriumCoreMat,
        atriumRingMats,
        corridorSlugs,
        corridorJaws,
        interiorSprites,
        bloomThreshold: mode === 'atrium' ? 1.18 : mode === 'exterior' ? 0.96 : 0.92,
        bloomStrength: mode === 'atrium' ? 0.36 : mode === 'exterior' ? 0.44 : 0.40,
        exposure: mode === 'corridor' ? 1.06 : mode === 'atrium' ? 0.96 : 1.04
      };
    }
  }

  App.Timeline = Timeline;
})(window);
