// js/scene.js - 78-Second Pure Deterministic 45-Ship Armada, 4 Interiors,
// 4-Weapon Barrage, Multi-Stage Voxel Shattering, Contoured Shields & C1-Seamless Camera Director!
window.App = window.App || {};

(function (App) {
  const M = App.Math;
  const TOTAL_DURATION = 78.0;

  // Deterministic export run segments (all integer-second boundaries -> exact frame counts at 3fps & 60fps!)
  const RUNS = [
    { id: 'act1_fleet',     start: 0,  duration: 21 }, // 0..21s  Exterior scale reveal + shuttle chase through wing arch into hangar
    { id: 'act2_interiors', start: 21, duration: 23 }, // 21..44s Hangar -> Command Bridge -> Power Core Atrium -> Energy Conduit Corridor
    { id: 'act3_barrage',   start: 44, duration: 20 }, // 44..64s Main Beam, Pulse Turrets, Quad CIWS, 28 Missiles & Multi-Stage Shatter
    { id: 'act4_shields',   start: 64, duration: 14 }, // 64..78s Fleet Contoured Shields, Two-Stage Thruster Overdrive & C1 Loop Wrap
  ];

  // =========================================================================
  // 1. FLEET FORMATION ROSTER (1 Colossal Flagship + 20 Close-Escorts + 24 Vanguards = 45 Warships!)
  // =========================================================================
  function buildFleetRoster() {
    const rng = M.mulberry32(202611);
    const escorts = [];

    // --- 20 CLOSE-ESCORTS (近卫舰, Length 184) flanking, dorsal/ventral guard & deep rear columns ---
    const closePositions = [
      // CE #0: Hero foreground port-flank Close-Escort (stars in Shot 1 scale pass & Shot 8a Quad-CIWS barrage!)
      { p: [-295, -24,  285], spread: [-105, -14, 175], hero: 'ciws' },
      // CE #1: Starboard near flank escort (elevated cleanly clear of Shot 1 & Shot 2 hangar approach!)
      { p: [ 330, 155,  295], spread: [105,  22,  35] },
      // Mid-flank staggered elevations
      { p: [-345,  96, -155], spread: [-110, 42, -10] },
      { p: [ 360, -74, -195], spread: [115, -30, -15] },
      { p: [-230, -165,  65], spread: [-80, -55,  20] },
      { p: [ 250, 152,  -55], spread: [ 85,  60,  10] },
      // CE #6: Forward port close-guard (positioned cleanly clear of Shot 7 Pulse Turret sightline!)
      { p: [-310, 128,  460], spread: [-135, 62,  35] },
      { p: [ 270, -56,  420], spread: [120, -28,  25] },
      // Aft & trailing escort columns (creating immense layered fleet depth behind flagship!)
      { p: [-268,  18, -565], spread: [-75,  15, -25] },
      { p: [ 278, -22, -595], spread: [ 80, -15, -25] },
      { p: [-485, -65, -430], spread: [-120,-20, -20] },
      { p: [ 495,  88, -460], spread: [120,  30, -20] },
      { p: [-178, 168, -745], spread: [-65,  45, -35] },
      { p: [ 198,-158, -785], spread: [ 70, -45, -35] },
      { p: [-425,  52, -965], spread: [-90,  20, -40] },
      { p: [ 445, -48,-1025], spread: [ 95, -20, -40] },
      { p: [-645, 140, -760], spread: [-110, 35, -30] },
      { p: [ 665,-130, -820], spread: [110, -35, -30] },
      // Deep trailing rearguard echelon (adds extra long-range fleet column!)
      { p: [-290, -110,-1240], spread: [-80, -25, -45] },
      { p: [ 310,  125,-1290], spread: [ 85,  25, -45] },
    ];

    closePositions.forEach((c, idx) => {
      escorts.push({
        id: `ce_${idx}`,
        type: 'close',
        basePos: c.p,
        spreadOffset: c.spread,
        hero: c.hero || null,
        phase: rng() * Math.PI * 2,
        freq: 1 + (idx % 3),
        shieldDelay: 0.60 + (Math.hypot(c.p[0], c.p[1], c.p[2]) / 1650) * 2.15,
        shieldScale: [78, 49, 114],
        engines: [
          { p: [0, 0, -90], r: 9.5 },
          { p: [-24, 0, -86], r: 6.5 },
          { p: [ 24, 0, -86], r: 6.5 },
        ],
        ciwsMounts: [
          [-24, 26, 28], [24, 26, 28],
          [-30, 26, -34], [30, 26, -34],
        ],
      });
    });

    // --- 24 VANGUARD ESCORTS (前卫舰, Length 216) sweeping forward spearhead & outer perimeter ---
    const vanguardPositions = [
      // VG #0: Hero foreground port Vanguard (glides past lower-right at t=2..4s, clears lane for CE #0 during combat!)
      { p: [-415,  28,  685], spread: [-195,  95,  65], hero: 'opener' },
      // VG #1 & VG #2: Hero starboard missile-launch Vanguards (star in Shot 8b 28-missile ripple!)
      { p: [ 340,  54,  655], spread: [110,  24,  25], hero: 'missile1' },
      { p: [ 415, -48,  805], spread: [120, -25,  20], hero: 'missile2' },
      // Forward multi-tier spearhead wedge
      { p: [-445, -52,  825], spread: [-130,-25,  15], hero: 'missile3' },
      { p: [ 195, 165,  770], spread: [ 90,  65,  15] },
      { p: [-205,-158,  790], spread: [-95, -60,  15] },
      // VG #6: Kept cleanly below Act IV starboard acceleration fly-over path (`y=28`, camera at `y=205`!)
      { p: [ 585,  28,  325], spread: [155,  22, -20] },
      { p: [-595,-118,  455], spread: [-155,-45,  10] },
      // Wide outer perimeter flank wings (creating sweeping spatial width & occlusion parallax!)
      { p: [ 680, -42,  120], spread: [160, -15,   0] },
      { p: [-695,  48,   95], spread: [-160, 20,   0] },
      { p: [ 830,  85, -280], spread: [140,  40, -15] },
      { p: [-790,-175, -270], spread: [-140,-50, -15] },
      // Far advance pickets & deep upper/lower echelons
      { p: [-560, 210, 1020], spread: [-140, 60, -40] },
      { p: [ 575,-205, 1040], spread: [145, -60, -40] },
      { p: [-310, 275,  510], spread: [-100, 75,  10] },
      { p: [ 320,-265,  495], spread: [100, -75,  10] },
      { p: [-840,  75,  760], spread: [-145, 25, -10] },
      { p: [ 860, -82,  740], spread: [150, -25, -10] },
      { p: [-620,-240, -680], spread: [-110,-55, -30] },
      { p: [ 640, 250, -710], spread: [115,  55, -30] },
      // Extra outer deep wing vanguard echelon (bringing fleet to 45 warships!)
      { p: [-960, -85, -120], spread: [-130,-25, -20] },
      { p: [ 980,  92, -160], spread: [135,  25, -20] },
      { p: [-760, 240,-1080], spread: [-100, 40, -35] },
      { p: [ 780,-230,-1120], spread: [105, -40, -35] },
    ];

    vanguardPositions.forEach((v, idx) => {
      escorts.push({
        id: `vg_${idx}`,
        type: 'vanguard',
        basePos: v.p,
        spreadOffset: v.spread,
        hero: v.hero || null,
        phase: rng() * Math.PI * 2,
        freq: 1 + ((idx + 1) % 3),
        shieldDelay: 0.90 + (Math.hypot(v.p[0], v.p[1], v.p[2]) / 1650) * 2.25,
        shieldScale: [90, 40, 130],
        engines: [
          { p: [0, 0, -106], r: 7.5 },
          { p: [-21, 0, -100], r: 5.5 },
          { p: [ 21, 0, -100], r: 5.5 },
        ],
      });
    });

    return escorts;
  }

  const ESCORTS = buildFleetRoster();

  // Flagship weapon mounts & engines
  const FLAGSHIP_ENGINES = [
    { p: [0, 4, -554],    r: 25.5 }, // Colossal central bell
    { p: [-66, -2, -522], r: 19.0 }, // Flank primary bells
    { p: [ 66, -2, -522], r: 19.0 },
    { p: [-46, 46, -474], r: 10.5 }, // Dorsal trim bells
    { p: [ 46, 46, -474], r: 10.5 },
    { p: [-38,-42, -488], r:  9.5 }, // Ventral trim bells
    { p: [ 38,-42, -488], r:  9.5 },
    { p: [-148, 4, -286], r: 12.0 }, // Outrigger wing verniers
    { p: [ 148, 4, -286], r: 12.0 },
  ];

  // 10 Hull-mounted Pulse Turrets (flush on upgraded barbettes!) + 4 Floating Tactical Hover Pylons!
  const PULSE_TURRETS = [
    { p: [-56, 63,  165], hover: false, side: -1, phase: 0 },
    { p: [ 56, 63,  165], hover: false, side:  1, phase: 1 },
    { p: [-62, 67,   45], hover: false, side: -1, phase: 2 },
    { p: [ 62, 67,   45], hover: false, side:  1, phase: 3 },
    { p: [-66, 67,  -75], hover: false, side: -1, phase: 4 },
    { p: [ 66, 67,  -75], hover: false, side:  1, phase: 5 },
    { p: [-154, 45,  25], hover: false, side: -1, phase: 6 },
    { p: [ 154, 45,  25], hover: false, side:  1, phase: 7 },
    { p: [-156, 39,-115], hover: false, side: -1, phase: 8 },
    { p: [ 156, 39,-115], hover: false, side:  1, phase: 9 },
    // 4 Floating Tactical Hover Pylons flanking the flagship (clearly visible in Shot 7 Pulse showcase!)
    { p: [-226, 56, 130], hover: true,  side: -1, phase: 10 },
    { p: [ 226, 56, 130], hover: true,  side:  1, phase: 11 },
    { p: [-230, 38, -65], hover: true,  side: -1, phase: 12 },
    { p: [ 230, 38, -65], hover: true,  side:  1, phase: 13 },
  ];

  // =========================================================================
  // 2. ASTEROID CLUSTER ROSTER & COMBAT TARGET ASSIGNMENTS
  // =========================================================================
  const ASTEROIDS = [
    // Hero A1: Flagship Spinal Beam Main Cannon Target (cleaves cleanly in half at 47.6s!)
    {
      id: 'A1_beam', model: 'heroBeam',
      combatPos: [32, 16, 1240], rotSpeed: [0.04, 0.07, 0.03], initRot: [0.3, 0.5, 0.2],
      hitStart: 45.8, shatterTime: 47.6, shatterPower: 48,
    },
    // Hero A2: Vanguard Missile Salvo Target (delayed colossal core rupture at 59.7s!)
    {
      id: 'A2_missile', model: 'heroMissile',
      combatPos: [205, -24, 1445], rotSpeed: [-0.05, 0.06, -0.04], initRot: [0.8, 1.4, -0.3],
      hitStart: 57.3, shatterTime: 59.7, shatterPower: 60,
    },
    // Medium B1 & B2: Flagship Pulse Turret Targets!
    {
      id: 'B1_pulse', model: 'medA',
      combatPos: [-225, 62, 1110], rotSpeed: [0.08, -0.09, 0.05], initRot: [0.2, 2.1, 0.4],
      hitStart: 48.0, shatterTime: 49.7, shatterPower: 40,
    },
    {
      id: 'B2_pulse', model: 'medB',
      combatPos: [260, 82, 1165], rotSpeed: [-0.07, 0.11, 0.06], initRot: [1.1, 0.7, -0.5],
      hitStart: 48.8, shatterTime: 50.8, shatterPower: 40,
    },
    // Small C1..C4: Close-Escort Rapid-Fire Quad-CIWS Targets!
    {
      id: 'C1_ciws', model: 'smallA',
      combatPos: [-355, -28, 915], rotSpeed: [0.16, 0.22, -0.14], initRot: [0.4, 0.8, 1.2],
      hitStart: 51.6, shatterTime: 52.8, shatterPower: 44,
    },
    {
      id: 'C2_ciws', model: 'smallB',
      combatPos: [-240, -76, 855], rotSpeed: [-0.18, 0.15, 0.19], initRot: [1.5, -0.4, 0.6],
      hitStart: 52.2, shatterTime: 53.6, shatterPower: 44,
    },
    {
      id: 'C3_ciws', model: 'smallA',
      combatPos: [-425, 42, 975], rotSpeed: [0.14, -0.19, 0.12], initRot: [2.2, 0.3, -0.9],
      hitStart: 53.0, shatterTime: 54.4, shatterPower: 44,
    },
    {
      id: 'C4_ciws', model: 'smallB',
      combatPos: [315, -58, 955], rotSpeed: [-0.15, -0.17, 0.14], initRot: [0.9, 1.9, 0.1],
      hitStart: 52.6, shatterTime: 54.2, shatterPower: 42,
    },
    // Unhit Ambient Framing & Depth Parallax Rocks
    { id: 'D1', model: 'medA',   combatPos: [-560, 145, 1480], rotSpeed: [0.05, 0.06, -0.04], initRot: [0.1, 1.1, 0.7], hitStart: 999, shatterTime: 999, shatterPower: 0 },
    { id: 'D2', model: 'medB',   combatPos: [ 545, 175, 1620], rotSpeed: [-0.06, 0.04, 0.05], initRot: [1.4, 0.2, 1.1], hitStart: 999, shatterTime: 999, shatterPower: 0 },
    { id: 'D3', model: 'smallA', combatPos: [-110, 155, 1020], rotSpeed: [0.11, -0.08, 0.09], initRot: [0.7, 2.3, 0.2], hitStart: 999, shatterTime: 999, shatterPower: 0 },
    { id: 'D4', model: 'smallB', combatPos: [ 455,-140, 1280], rotSpeed: [-0.09, 0.12, -0.08], initRot: [2.0, 0.5, 1.7], hitStart: 999, shatterTime: 999, shatterPower: 0 },
    { id: 'D5', model: 'smallA', combatPos: [-480,-150, 1210], rotSpeed: [0.10, 0.09, 0.07], initRot: [0.5, 1.6, 2.4], hitStart: 999, shatterTime: 999, shatterPower: 0 },
  ];

  function getClusterZShift(t) {
    if (t < 44.0) {
      const u = t / 44.0;
      const ease = 1 - Math.pow(1 - u, 1.55);
      return M.lerp(2350, 0, ease);
    } else if (t < 64.0) {
      return -(t - 44.0) * 6.5;
    } else {
      const u = (t - 64.0) / 13.0;
      const accel = Math.pow(Math.min(1.12, u), 2.15);
      return -130.0 - accel * 5200.0;
    }
  }

  function getNextClusterZShift(t) {
    if (t < 68.0) return 99999;
    const u = (t - 68.0) / 10.0;
    return M.lerp(5600, 2350, M.easeInOutCubic(u));
  }

  // =========================================================================
  // 3. DETERMINISTIC COMBAT EVENT SCHEDULES (4 DISTINCT WEAPON RHYTHMS!)
  // =========================================================================
  function buildCombatEvents() {
    const rng = M.mulberry32(998877);

    // A. Flagship Pulse Turret + Hover Pylon Salvos (t = 47.0 .. 53.6s, staggered half-beat grouped volleys!)
    const pulseShots = [];
    for (let wave = 0; wave < 6; wave++) {
      for (let ti = 0; ti < PULSE_TURRETS.length; ti++) {
        const tur = PULSE_TURRETS[ti];
        const baseFire = 47.05 + wave * 0.86 + (ti % 4) * 0.145 + (tur.hover ? 0.07 : 0);
        const targetIdx = (ti % 3 === 2) ? 0 : (tur.side < 0 ? 2 : 3);
        // Twin-barrel grouped double pulse!
        for (let dbl = 0; dbl < 2; dbl++) {
          const tFire = baseFire + dbl * 0.125;
          const aimOff = [(rng() - 0.5) * 54, (rng() - 0.5) * 40, (rng() - 0.5) * 34];
          const flightTime = 0.54 + rng() * 0.10;
          pulseShots.push({
            turretIdx: ti,
            tFire,
            tHit: tFire + flightTime,
            targetIdx,
            aimOff,
          });
        }
      }
    }

    // B. Close-Escort Quad-Barrel CIWS Point-Defense Bursts (t = 50.9 .. 56.8s!)
    // Targets nearby small rocks C1..C4 AND already-split chunks of A1!
    const ciwsShots = [];
    const activeCE = [0, 1, 4, 6, 7];
    const ciwsTargets = [4, 5, 6, 7];
    for (const ceIdx of activeCE) {
      const isHero = ceIdx === 0;
      const bursts = isHero ? 8 : 4;
      for (let b = 0; b < bursts; b++) {
        const tBurst = 50.9 + b * 0.64 + (ceIdx * 0.09) % 0.35;
        const targetIdx = isHero ? (b === 5 ? 0 : ciwsTargets[b % 3]) : ciwsTargets[(ceIdx + b) % ciwsTargets.length];
        const rounds = isHero ? 12 : 6;
        for (let r = 0; r < rounds; r++) {
          const tFire = tBurst + r * 0.048; // Crisp dense staccato rapid-fire cadence!
          const mountIdx = (r + b) % 4;
          const aimOff = [(rng() - 0.5) * 38, (rng() - 0.5) * 30, (rng() - 0.5) * 28];
          const flightTime = 0.34 + rng() * 0.07;
          ciwsShots.push({
            escortIdx: ceIdx,
            mountIdx,
            tFire,
            tHit: tFire + flightTime,
            targetIdx,
            aimOff,
          });
        }
      }
    }

    // C. Vanguard Escort Curved-Arc Voxel Missile Salvos (28 real 18-voxel missiles, t = 54.0 .. 60.4s!)
    // Indices 20..43 in ESCORTS are Vanguards (20 close escorts first -> VG #0=20, VG #1=21, VG #2=22, VG #3=23...)
    const missiles = [];
    const launchVGs = [21, 22, 20, 23, 24, 25];
    for (let m = 0; m < 28; m++) {
      const vgIdx = launchVGs[m % launchVGs.length];
      const isHeroVG = (vgIdx === 21 || vgIdx === 22);
      const cellSlot = Math.floor(m / launchVGs.length) % 6;
      const side = (m % 2 === 0) ? 1 : -1;
      const localLaunch = [side * 55, 16, -32 + cellSlot * 15];
      const tLaunch = 54.02 + m * 0.092; // Crisp rhythmic cascading ripple launch!
      const tIgnite = tLaunch + 0.35;    // Clear launch silo before blazing booster ignition!
      const flightDur = 2.55 + (m % 5) * 0.23 + rng() * 0.24;
      const tHit = tIgnite + flightDur;
      const targetIdx = (m % 7 === 6) ? 3 : 1; // Overwhelming salvo dives into Hero A2!
      const aimOff = [(rng() - 0.5) * 90, (rng() - 0.5) * 74, (rng() - 0.5) * 60];
      const arcOutX = side * (125 + rng() * 145) + (isHeroVG ? 58 : 0);
      const arcOutY = 78 + (rng() - 0.35) * 145;
      const arcMidZ = 225 + rng() * 145;

      missiles.push({
        id: m,
        escortIdx: vgIdx,
        localLaunch,
        tLaunch,
        tIgnite,
        tHit,
        targetIdx,
        aimOff,
        arcOut: [arcOutX, arcOutY, arcMidZ],
      });
    }

    // D. Pre-seeded deterministic flying 1-unit voxel debris shards spawned on hit & shatter!
    const debrisParticles = [];
    ASTEROIDS.forEach((ast, aIdx) => {
      if (ast.shatterTime > 100) return;
      const count = (aIdx <= 1) ? 58 : (aIdx <= 3 ? 28 : 18);
      for (let i = 0; i < count; i++) {
        const theta = rng() * Math.PI * 2;
        const phi = Math.acos(2 * rng() - 1);
        const dir = [
          Math.sin(phi) * Math.cos(theta),
          Math.cos(phi),
          Math.sin(phi) * Math.sin(theta),
        ];
        const speed = 28 + rng() * (aIdx <= 1 ? 118 : 82);
        // First 25% of shards spray off early during weapon impacts (chipping rock before full split!)
        const earlyChip = i < Math.floor(count * 0.25);
        const tSpawn = earlyChip
          ? M.lerp(ast.hitStart + 0.25, ast.shatterTime, rng())
          : ast.shatterTime + rng() * 0.24;
        debrisParticles.push({
          astIdx: aIdx,
          variant: i % 8,
          startOff: M.v3Scale(dir, rng() * (aIdx <= 1 ? 42 : 20)),
          vel: M.v3Scale(dir, speed),
          rotVel: [(rng() - 0.5) * 4.2, (rng() - 0.5) * 4.2, (rng() - 0.5) * 4.2],
          initRot: [rng() * 6.28, rng() * 6.28, rng() * 6.28],
          tSpawn,
        });
      }
    });

    return { pulseShots, ciwsShots, missiles, debrisParticles };
  }

  const COMBAT = buildCombatEvents();

  // =========================================================================
  // 4. EXTERIOR & INTERIOR ARROWHEAD SHUTTLE CHOREOGRAPHY
  // =========================================================================
  function evalExteriorShuttles(t) {
    const list = [];
    const tau = (t / TOTAL_DURATION) * Math.PI * 2;

    // Hero Shuttle S0: Leads cleanly ahead of Shot 2 camera through sculpted Wing Approach Arch into Starboard Hangar Mouth!
    const heroPath = [
      { t: 0.0,  p: [155, -24,  410] },
      { t: 5.0,  p: [188,  48,  150] },
      { t: 10.0, p: [195,  62, -240] },
      { t: 14.2, p: [244,  16,  195] },
      { t: 16.5, p: [212,   6,   76] },
      { t: 18.6, p: [154,   1,   12] },
      { t: 20.0, p: [104,  -1,   -6] },
      { t: 21.3, p: [ 62,  -2,  -16] },
      { t: 28.0, p: [120,  12, -160] },
      { t: 38.0, p: [215, -45, -360] },
      { t: 52.0, p: [255,  72, -120] },
      { t: 66.0, p: [210,  44,  280] },
      { t: 78.0, p: [155, -24,  410] },
    ];
    const pS0 = M.evalSplineVec3(heroPath, 'p', t);
    const pS0Next = M.evalSplineVec3(heroPath, 'p', (t + 0.15) % TOTAL_DURATION);
    list.push({ pos: pS0, dir: M.v3Norm(M.v3Sub(pS0Next, pS0)), isHero: true, parked: false });

    // Wingman Shuttle S1 flying tight echelon beside Hero S0 during Shot 2!
    const pS1 = [pS0[0] + 24, pS0[1] - 10, pS0[2] - 32];
    const pS1Next = [pS0Next[0] + 24, pS0Next[1] - 10, pS0Next[2] - 32];
    list.push({ pos: pS1, dir: M.v3Norm(M.v3Sub(pS1Next, pS1)), isHero: false, parked: false });

    // 2 Parked Exterior Arrowhead Shuttles visibly resting inside the Flagship's lit Starboard Hangar Alcoves!
    list.push({ pos: [76, -19, -56], dir: M.v3Norm([0.85, 0, 0.52]), isHero: false, parked: true });
    list.push({ pos: [76, -19,  50], dir: M.v3Norm([0.85, 0, -0.52]), isHero: false, parked: true });

    // 6 Continuous Patrol / Launch / Return Shuttles gliding along flagship prow, ventral keel, engines & flanks!
    const loops = [
      { rx: 140, ry: 48, rz: 440, cx: 45,  cy: 25, cz: 80,  speed: 2, phase: 0.4 },
      { rx: 145, ry: 42, rz: 420, cx: -50, cy:-38, cz: 60,  speed: 2, phase: 2.6 },
      { rx: 120, ry: 34, rz: 310, cx: 15,  cy:-74, cz:-280, speed: 3, phase: 1.2 },
      { rx: 175, ry: 55, rz: 380, cx: 0,   cy: 96, cz:-120, speed: 2, phase: 4.1 },
      { rx: 130, ry: 22, rz: 240, cx: -150,cy:  4, cz:  40, speed: 3, phase: 0.9 },
      { rx: 125, ry: 26, rz: 260, cx: 165, cy:-12, cz: -40, speed: 3, phase: 3.7 },
    ];
    for (const lp of loops) {
      const a = tau * lp.speed + lp.phase;
      const a2 = a + 0.04;
      const p1 = [lp.cx + Math.cos(a) * lp.rx, lp.cy + Math.sin(a * 2) * lp.ry * 0.5, lp.cz + Math.sin(a) * lp.rz];
      const p2 = [lp.cx + Math.cos(a2) * lp.rx, lp.cy + Math.sin(a2 * 2) * lp.ry * 0.5, lp.cz + Math.sin(a2) * lp.rz];
      list.push({ pos: p1, dir: M.v3Norm(M.v3Sub(p2, p1)), isHero: false, parked: false });
    }
    return list;
  }

  // Evaluate interior shuttles & animated maintenance cranes inside the 396-voxel Hangar (t = 21..26.8s)
  function evalHangarActors(t) {
    const lt = t - 21.0;
    const shuttles = [];

    // 10 Parked Arrowhead Shuttles neatly docked inside recessed side alcoves, angled visibly toward runway!
    const alcoveZs = [-156, -96, -36, 24, 84, 144];
    for (let i = 0; i < alcoveZs.length; i++) {
      const az = alcoveZs[i];
      if (i !== 2) {
        shuttles.push({ pos: [-43, -25, az], dir: M.v3Norm([0.52, 0, 0.85]), docked: true });
      }
      if (i !== 4) {
        shuttles.push({ pos: [ 43, -25, az], dir: M.v3Norm([-0.52, 0, 0.85]), docked: true });
      }
    }

    // Hero Incoming Shuttle entering smoothly down the illuminated central runway!
    const inZ = M.lerp(116, -138, M.clamp(lt / 6.0, 0, 1));
    const inX = Math.sin(lt * 0.65) * 5 - 4;
    const inY = M.lerp(-4, -18, M.smoothstep(0, 5.2, lt));
    shuttles.push({ pos: [inX, inY, inZ], dir: M.v3Norm([Math.cos(lt * 0.65) * 3, -2.5, -42]), docked: false });

    // Wingman Incoming Shuttle leading ahead on starboard lane
    shuttles.push({
      pos: [inX + 18, inY - 2, inZ - 38],
      dir: M.v3Norm([Math.cos(lt * 0.65) * 2, -2, -42]),
      docked: false,
    });

    // Outbound Shuttle lifting off from deep left alcove -> accelerating straight out the open +Z launch mouth!
    const outZ = M.lerp(-135, 228, M.clamp(lt / 5.6, 0, 1));
    const outX = M.lerp(-38, 12, M.smoothstep(0, 2.2, lt));
    const outY = M.lerp(-22, 7, M.smoothstep(0, 2.4, lt));
    shuttles.push({ pos: [outX, outY, outZ], dir: M.v3Norm([8, 6, 65]), docked: false });

    // 4 Animated Overhead Abstract Maintenance Rigs gently gliding & scanning over docked shuttles
    const rigs = [
      { pos: [-44, 19, -96 + Math.sin(t * 0.7) * 14],  rotY: 0 },
      { pos: [ 44, 19,  24 + Math.cos(t * 0.65) * 16], rotY: 0 },
      { pos: [-44, 19,  84 + Math.sin(t * 0.8 + 1) * 12], rotY: 0 },
      { pos: [ 44, 19, -36 + Math.cos(t * 0.75 + 2) * 14], rotY: 0 },
    ];

    return { shuttles, rigs };
  }

  // =========================================================================
  // 5. CAMERA DIRECTOR — 78s CONTINUOUS CINEMATOGRAPHY WITH MATHEMATICAL C1 LOOP!
  // =========================================================================
  // UNIFIED CYCLIC EXTERIOR SPLINE covering 58.2 -> 64.0 (export seam) -> 78.0 <-> 0.0 (loop seam) -> 14.8!
  // Guarantees ZERO velocity discontinuity across BOTH the 64.0s export boundary AND the 78.0 <-> 0.0s loop wrap!
  const CYCLIC_EXTERIOR_KEYS = [
    { t: 58.2, pos: [ 585,  -8, 1065], tgt: [205, -22, 1365], fov: 48, roll:  0.02 }, // Missiles diving into Hero A2!
    { t: 59.8, pos: [ 495,  48, 1145], tgt: [205, -24, 1405], fov: 48, roll: -0.02 }, // Delayed core rupture splits A2!
    { t: 61.8, pos: [ 320, 168, 1235], tgt: [ 75,  10,  660], fov: 48, roll: -0.04 }, // Sweep back across tumbling slabs & smoke!
    { t: 64.0, pos: [-260, 238, 1220], tgt: [  0,  12,  100], fov: 48, roll: -0.02 }, // Export seam (C1 smooth!) -> 45-ship armada!
    { t: 67.2, pos: [ 465, 268,  965], tgt: [  0,  12,   45], fov: 49, roll:  0.03 }, // Grand contoured shield cascade panorama!
    { t: 70.6, pos: [ 735, 205, -155], tgt: [  0,   8, -220], fov: 51, roll:  0.04 }, // Aft-oblique sweep: 9 Flagship + 132 Escort overdrive plumes ignite!
    { t: 73.6, pos: [ 640, 210,  775], tgt: [ 10,  12,  110], fov: 50, roll:  0.01 }, // Surge swiftly forward past shielded armada & whipping debris!
    { t: 76.2, pos: [-290, 168, 1280], tgt: [ 12,  10,  100], fov: 48, roll: -0.01 }, // Bank across advancing bow wave!
    { t: 78.0, pos: [-635, 134, 1140], tgt: [ 15,   8,   95], fov: 46, roll: -0.02 }, // EXACT C1 LOOP SEAM (t = 78.0 === t = 0.0)!
    { t: 81.0, pos: [-575,  80,  740], tgt: [ 15,   8,  130], fov: 47, roll: -0.04 }, // t=3.0s: Vanguard VG #0 glides past foreground!
    { t: 83.8, pos: [-455,  32,  415], tgt: [ 22,   4,  105], fov: 48, roll: -0.04 }, // t=5.8s: Close-Escort CE #0 vs colossal Flagship flank!
    { t: 86.4, pos: [-305, -96, -135], tgt: [ 20, -34, -115], fov: 50, roll:  0.04 }, // t=8.4s: Swoop beneath cathedral ribbed ventral keel!
    { t: 88.8, pos: [-180, -34, -740], tgt: [ 10,   4, -460], fov: 50, roll:  0.06 }, // t=10.8s: 9 recessed engine bells + Ringed Planet + Moon!
    { t: 91.0, pos: [ 325, 140, -580], tgt: [ 25,  14,  -60], fov: 48, roll: -0.05 }, // t=13.0s: Soar up starboard aft showing 45-ship armada!
    { t: 92.8, pos: [ 455, 118,  215], tgt: [ 95,  16,   55], fov: 47, roll: -0.03 }, // t=14.8s: Sweep forward into starboard wing canyon!
  ];

  function evaluateCamera(t) {
    // --- UNIFIED CYCLIC EXTERIOR SEQUENCE: Shot 9 (58.2..64), Act IV (64..78), Shot 1 (0..14.8) ---
    if (t < 14.8 || t >= 58.2) {
      const ct = (t < 14.8) ? (t + TOTAL_DURATION) : t;
      return {
        mode: 'exterior',
        pos: M.evalSplineVec3(CYCLIC_EXTERIOR_KEYS, 'pos', ct),
        target: M.evalSplineVec3(CYCLIC_EXTERIOR_KEYS, 'tgt', ct),
        fov: M.evalSplineScalar(CYCLIC_EXTERIOR_KEYS, 'fov', ct, 48),
        roll: M.evalSplineScalar(CYCLIC_EXTERIOR_KEYS, 'roll', ct, 0),
      };
    }

    // --- SHOT 2 (14.8 .. 21.0s): Open-Air Shuttle Chase THROUGH Sculpted Wing Approach Arch into Hangar Mouth! ---
    if (t < 21.0) {
      const keys = [
        { t: 14.8, pos: [ 310,  22,  245], tgt: [195,   8,   75], fov: 48, roll: -0.03 },
        { t: 17.0, pos: [ 262,  10,  112], tgt: [165,   2,   18], fov: 49, roll: -0.03 },
        { t: 19.0, pos: [ 202,   4,   34], tgt: [112,   0,   -4], fov: 51, roll: -0.02 },
        { t: 20.3, pos: [ 148,   3,    8], tgt: [ 82,  -2,  -12], fov: 53, roll:  0.00 },
        { t: 21.0, pos: [ 112,   2,   -8], tgt: [ 62,  -2,  -20], fov: 55, roll:  0.00 },
      ];
      return {
        mode: 'exterior',
        pos: M.evalSplineVec3(keys, 'pos', t),
        target: M.evalSplineVec3(keys, 'tgt', t),
        fov: M.evalSplineScalar(keys, 'fov', t, 50),
        roll: M.evalSplineScalar(keys, 'roll', t, 0),
      };
    }

    // --- ACT II: FOUR MONUMENTAL INTERIOR SPACES (21.0 .. 44.0s) ---
    // Shot 3: Through-Going Shuttle Hangar (21.0 .. 26.8s)
    if (t < 26.8) {
      const keys = [
        { t: 21.0, pos: [  16,  12,  178], tgt: [ -4,  -8, -110], fov: 56, roll:  0.00 },
        { t: 22.8, pos: [  14,  10,  108], tgt: [ -6,  -8, -135], fov: 55, roll: -0.02 },
        { t: 24.8, pos: [ -12,   4,   24], tgt: [  4,  -6, -162], fov: 55, roll:  0.02 },
        { t: 26.3, pos: [  16,   0,  -66], tgt: [ 22,  -2, -170], fov: 52, roll:  0.02 },
        { t: 26.8, pos: [  28,   0,  -86], tgt: [ 36,   0, -120], fov: 50, roll:  0.00 },
      ];
      return {
        mode: 'hangar',
        pos: M.evalSplineVec3(keys, 'pos', t),
        target: M.evalSplineVec3(keys, 'tgt', t),
        fov: M.evalSplineScalar(keys, 'fov', t, 55),
        roll: M.evalSplineScalar(keys, 'roll', t, 0),
      };
    }

    // Shot 4: Wide Command Bridge (26.8 .. 32.8s) — Elevated crisp framing of Dark Nexus + 3D Holo + Live Armada outside!
    if (t < 32.8) {
      const keys = [
        { t: 26.8, pos: [ -24,  21,  -54], tgt: [  6,  17,   36], fov: 54, roll: -0.02 },
        { t: 28.6, pos: [ -18,  26,  -38], tgt: [  2,  18,   48], fov: 52, roll: -0.02 },
        { t: 30.5, pos: [   4,  33,  -24], tgt: [  4,  20,   90], fov: 50, roll:  0.00 }, // Clean separation between Holo below & Prow+Armada outside!
        { t: 32.1, pos: [  20,  31,    8], tgt: [  8,  19,  195], fov: 48, roll:  0.02 },
        { t: 32.8, pos: [  24,  26,   36], tgt: [ 24,  18,   66], fov: 48, roll:  0.01 },
      ];
      return {
        mode: 'bridge',
        pos: M.evalSplineVec3(keys, 'pos', t),
        target: M.evalSplineVec3(keys, 'tgt', t),
        fov: M.evalSplineScalar(keys, 'fov', t, 50),
        roll: M.evalSplineScalar(keys, 'roll', t, 0),
      };
    }

    // Shot 5: Multi-Tier Power Core Atrium (32.8 .. 38.6s) — Sweeping vertical spiral inside wide 184-voxel void!
    if (t < 38.6) {
      const keys = [
        { t: 32.8, pos: [ -66, -68,   44], tgt: [  0, -10,    0], fov: 60, roll: -0.04 },
        { t: 34.6, pos: [ -58, -22,   58], tgt: [  0,   4,    0], fov: 60, roll: -0.03 },
        { t: 36.4, pos: [  18,  24,   76], tgt: [  0,   0,    0], fov: 62, roll:  0.03 },
        { t: 38.0, pos: [  64,  66,   38], tgt: [  0,   6,   -8], fov: 60, roll:  0.03 },
        { t: 38.6, pos: [  72,  76,   16], tgt: [ 26,  48,  -28], fov: 56, roll:  0.00 },
      ];
      return {
        mode: 'core',
        pos: M.evalSplineVec3(keys, 'pos', t),
        target: M.evalSplineVec3(keys, 'tgt', t),
        fov: M.evalSplineScalar(keys, 'fov', t, 58),
        roll: M.evalSplineScalar(keys, 'roll', t, 0),
      };
    }

    // Shot 6: Energy Loading & Conduit Corridor (38.6 .. 44.0s)
    if (t < 44.0) {
      const keys = [
        { t: 38.6, pos: [  -8,  -6, -158], tgt: [  0,   0,  188], fov: 56, roll: -0.03 },
        { t: 40.4, pos: [   6,   3,  -68], tgt: [  0,   1,  192], fov: 56, roll:  0.03 },
        { t: 42.2, pos: [  -4,   4,   24], tgt: [  0,   0,  196], fov: 58, roll: -0.02 },
        { t: 43.4, pos: [   0,   2,   96], tgt: [  0,   0,  204], fov: 59, roll:  0.00 },
        { t: 44.0, pos: [   0,   1,  126], tgt: [  0,   0,  210], fov: 60, roll:  0.00 },
      ];
      return {
        mode: 'corridor',
        pos: M.evalSplineVec3(keys, 'pos', t),
        target: M.evalSplineVec3(keys, 'tgt', t),
        fov: M.evalSplineScalar(keys, 'fov', t, 56),
        roll: M.evalSplineScalar(keys, 'roll', t, 0),
      };
    }

    // --- ACT III: UNOBSTRUCTED 4-WEAPON FLEET BARRAGE (44.0 .. 58.2s) ---
    // Shot 7 (44.0 .. 51.2s): Hero Close-up of Spinal Beam Main Cannon + Clean Wide Vista of 6 Pulse Turrets & 2 Hover Pylons!
    if (t < 51.2) {
      const keys = [
        { t: 44.0, pos: [-128,  88,  205], tgt: [ 14,  18,  790], fov: 50, roll: -0.03 }, // Full sculpted Spinal Cannon charging all 11 coils!
        { t: 46.2, pos: [-202, 114,  355], tgt: [ 24,  18, 1020], fov: 49, roll: -0.02 }, // Sustained Beam erupts from muzzle -> cleaving Hero A1!
        { t: 48.0, pos: [-295, 192,  -35], tgt: [-35,  36,  980], fov: 50, roll:  0.02 }, // 100% UNOBSTRUCTED view of 6 Deck Pulse Turrets & 2 Hover Pylons firing!
        { t: 49.8, pos: [-325, 178,  140], tgt: [-88,  42, 1060], fov: 49, roll:  0.03 }, // Grouped Pulse salvos hitting B1/B2 while Beam cuts off cleanly!
        { t: 51.2, pos: [-510,  62,  290], tgt: [-375, -24, 795], fov: 48, roll:  0.00 }, // Smooth lead into Close-Escort CE #0!
      ];
      return {
        mode: 'exterior',
        pos: M.evalSplineVec3(keys, 'pos', t),
        target: M.evalSplineVec3(keys, 'tgt', t),
        fov: M.evalSplineScalar(keys, 'fov', t, 49),
        roll: M.evalSplineScalar(keys, 'roll', t, 0),
      };
    }

    // Shot 8a (51.2 .. 54.6s): Hero Close-Escort CE #0 (at [-400,-38,460]) Full-Silhouette Quad-Barrel CIWS Showcase!
    if (t < 54.6) {
      const keys = [
        { t: 51.2, pos: [-552,  58,  300], tgt: [-375, -24,  790], fov: 48, roll: -0.03 }, // Heroic 3/4 dorsal view of ALL FOUR Quad-CIWS turrets!
        { t: 52.8, pos: [-532,  48,  390], tgt: [-355, -28,  875], fov: 47, roll: -0.02 }, // Alternating amber flashes & dense dashed tracer streams into C1/C2/C3!
        { t: 54.6, pos: [-492,  44,  485], tgt: [-325, -26,  915], fov: 48, roll:  0.02 },
      ];
      return {
        mode: 'exterior',
        pos: M.evalSplineVec3(keys, 'pos', t),
        target: M.evalSplineVec3(keys, 'tgt', t),
        fov: M.evalSplineScalar(keys, 'fov', t, 48),
        roll: M.evalSplineScalar(keys, 'roll', t, 0),
      };
    }

    // Shot 8b (54.6 .. 58.2s): Hero Vanguard Escorts VG #1 & VG #2 Rippling 28 Curved Voxel Missiles into Hero A2!
    const keys = [
      { t: 54.6, pos: [ 635, 152,  505], tgt: [ 415,  24,  775], fov: 49, roll:  0.03 }, // Crisp view of beveled 6-cell missile pods ripple-launching!
      { t: 56.2, pos: [ 685, 118,  745], tgt: [ 330,   0, 1150], fov: 50, roll:  0.04 }, // Swoop beside sweeping 3D curved missile smoke/ember arcs!
      { t: 58.2, pos: [ 585,  -8, 1065], tgt: [ 205, -22, 1365], fov: 48, roll:  0.02 }, // EXACT seam match into Shot 9!
    ];
    return {
      mode: 'exterior',
      pos: M.evalSplineVec3(keys, 'pos', t),
      target: M.evalSplineVec3(keys, 'tgt', t),
      fov: M.evalSplineScalar(keys, 'fov', t, 48),
      roll: M.evalSplineScalar(keys, 'roll', t, 0),
    };
  }

  // =========================================================================
  // 6. MASTER DETERMINISTIC STATE EVALUATOR: evaluate(globalTime)
  // =========================================================================
  function evaluate(rawTime) {
    const t = ((rawTime % TOTAL_DURATION) + TOTAL_DURATION) % TOTAL_DURATION;
    const tau = (t / TOTAL_DURATION) * Math.PI * 2;
    const cam = evaluateCamera(t);

    // Pre-fire fleet formation spread: 0 -> 1 (38..45s), holds during combat, reforms 1 -> 0 (61.5..70.5s)
    const spread = M.smoothstep(38.0, 45.0, t) * (1.0 - M.smoothstep(61.5, 70.5, t));

    // Two-stage Thruster Overdrive Surge (inner core ignites & lengthens FIRST at 70.2s, outer envelope surges 0.65s later!)
    // Seamlessly carries 0.45 -> 0.0 across 78.0s <-> 0.0..4.5s!
    let thrusterInnerBoost = 0.0;
    let thrusterOuterBoost = 0.0;
    if (t >= 70.2) {
      const upIn = M.smoothstep(70.2, 73.2, t);
      const upOut = M.smoothstep(70.85, 74.2, t);
      const settle = 1.0 - M.smoothstep(75.5, 78.0, t) * 0.55;
      thrusterInnerBoost = upIn * settle;
      thrusterOuterBoost = upOut * settle;
    } else if (t < 4.5) {
      const carry = 0.45 * (1.0 - M.smoothstep(0.0, 4.5, t));
      thrusterInnerBoost = carry;
      thrusterOuterBoost = carry;
    }
    const thrusterBoost = thrusterOuterBoost;
    const cruiseSpeed = 1.0 + thrusterBoost * 4.2;

    // Sequential Contoured Shield Deployment & Seamless Opener Residual Fade
    const evalShield = (delay) => {
      const tStart = 64.5 + delay;
      if (t >= tStart) {
        const dep = M.clamp((t - tStart) / 2.2, 0, 1);
        const alpha = M.smoothstep(tStart, tStart + 0.45, t) * M.lerp(0.95, 0.44, M.smoothstep(74.2, 78.0, t));
        return { deploy: dep, alpha, expand: M.lerp(0.82, 1.0, M.easeOutCubic(dep)) };
      } else if (t < 3.6) {
        const alpha = 0.44 * (1.0 - M.smoothstep(0.0, 3.6, t));
        return { deploy: 1.0, alpha, expand: 1.0 };
      }
      return { deploy: 0, alpha: 0, expand: 1.0 };
    };

    const flagshipShield = evalShield(0.0);

    // Flagship solemn periodic heave/roll
    const flagshipPos = [
      Math.sin(tau) * 3.5,
      Math.sin(tau * 2) * 2.5,
      0,
    ];
    const flagshipRot = [
      Math.sin(tau * 2) * 0.004,
      Math.sin(tau) * 0.005,
      Math.cos(tau) * 0.006,
    ];

    // Evaluate all 44 Escort Warships
    const escortStates = ESCORTS.map((e) => {
      const driftX = Math.sin(tau * e.freq + e.phase) * 14.0;
      const driftY = Math.cos(tau * e.freq + e.phase * 1.3) * 10.0;
      const driftZ = Math.sin(tau * e.freq + e.phase * 0.7) * 12.0;
      const surgeZ = thrusterBoost * (e.type === 'vanguard' ? 46 : 26) * Math.sin(M.clamp((t - 70.4) / 7.6, 0, 1) * Math.PI);
      const pos = [
        e.basePos[0] + e.spreadOffset[0] * spread + driftX,
        e.basePos[1] + e.spreadOffset[1] * spread + driftY,
        e.basePos[2] + e.spreadOffset[2] * spread + driftZ + surgeZ,
      ];
      const yaw = Math.cos(tau * e.freq + e.phase) * 0.025 + (e.spreadOffset[0] > 0 ? 1 : -1) * Math.sin(spread * Math.PI) * 0.045;
      const roll = -yaw * 1.6 + Math.sin(tau * e.freq + e.phase) * 0.03;
      const pitch = Math.sin(tau * e.freq + e.phase) * 0.018;
      return {
        def: e,
        pos,
        rot: [pitch, yaw, roll],
        shield: evalShield(e.shieldDelay),
        ciwsAim: [0, 0, 0, 0],
        ciwsFlash: [0, 0, 0, 0],
      };
    });

    // --- ASTEROID WORLD POSITIONS & FRACTURE STATE ---
    const zShift = getClusterZShift(t);
    const nextZShift = getNextClusterZShift(t);
    const asteroidWorldPos = (idx) => {
      const a = ASTEROIDS[idx];
      let clearX = 0, clearY = 0;
      if (t > 62.5) {
        const u = M.smoothstep(62.5, 67.2, t);
        const sideX = a.combatPos[0] >= 0 ? 1 : -1;
        const sideY = a.combatPos[1] >= 0 ? 1 : -1;
        clearX = sideX * 880 * u;
        clearY = sideY * 360 * u;
      }
      return [a.combatPos[0] + clearX, a.combatPos[1] + clearY, a.combatPos[2] + zShift];
    };

    const asteroidStates = ASTEROIDS.map((a, idx) => {
      const pos = asteroidWorldPos(idx);
      const rot = [
        a.initRot[0] + t * a.rotSpeed[0],
        a.initRot[1] + t * a.rotSpeed[1],
        a.initRot[2] + t * a.rotSpeed[2],
      ];
      let heat = 0;
      if (t >= a.hitStart) {
        if (t < a.shatterTime) {
          heat = M.smoothstep(a.hitStart, a.shatterTime, t) * 0.96;
        } else {
          const post = t - a.shatterTime;
          heat = 1.20 * Math.exp(-post * 0.21);
        }
      }
      const splitTime = Math.max(0, t - a.shatterTime);
      const preCrack = (t >= a.hitStart && t < a.shatterTime)
        ? Math.pow(M.smoothstep(a.hitStart, a.shatterTime, t), 2.2) * 6.5
        : 0;
      return { def: a, idx, pos, rot, heat, splitTime, preCrack };
    });

    // Next-cycle pristine approaching asteroids far ahead during loop wrap (68..78s)!
    const nextAsteroids = [];
    if (nextZShift < 50000) {
      for (let i = 0; i < 6; i++) {
        const a = ASTEROIDS[i];
        nextAsteroids.push({
          def: a,
          pos: [a.combatPos[0], a.combatPos[1], a.combatPos[2] + nextZShift],
          rot: [a.initRot[0], a.initRot[1], a.initRot[2]],
        });
      }
    }

    // --- FLAGSHIP SPINAL BEAM MAIN CANNON STATE (t = 44.0 .. 51.2s) ---
    let chargeProgress = 0.0;
    let muzzleChargeGlow = 0.0;
    let beamActive = false;
    let beamStrength = 0.0;
    let beamRadius = 1.0;
    const beamOrigin = [flagshipPos[0], flagshipPos[1] + 7, flagshipPos[2] + 506];
    const beamTarget = asteroidWorldPos(0);
    let beamStart = beamOrigin;
    const beamSparks = [];

    if (t >= 43.8 && t < 51.4) {
      if (t < 45.6) {
        chargeProgress = M.smoothstep(44.0, 45.55, t);
        muzzleChargeGlow = Math.pow(M.smoothstep(44.45, 45.6, t), 1.45);
      } else if (t < 49.35) {
        chargeProgress = 1.0;
        muzzleChargeGlow = 1.0 + 0.16 * Math.sin(t * 28.0);
        beamActive = true;
        beamStrength = M.smoothstep(45.6, 45.82, t);
        beamRadius = 1.0 + 0.15 * Math.sin(t * 32.0) + 0.08 * Math.sin(t * 53.0);
        // Active molten impact sparks spraying dramatically off Hero A1's beam cut!
        for (let k = 0; k < 20; k++) {
          const phase = ((t * 2.2 + k * 0.17) % 1.0);
          const ang = k * 2.3999 + t * 1.4;
          const elev = ((k % 5) - 2) * 0.35;
          const rad = 18 + phase * 125;
          beamSparks.push({
            pos: [
              beamTarget[0] + Math.cos(ang) * rad,
              beamTarget[1] + Math.sin(ang) * rad * 0.7 + elev * rad * 0.5,
              beamTarget[2] - phase * 95,
            ],
            size: (2.6 + (k % 3) * 1.4) * (1.0 - phase * 0.7),
            intensity: (1.0 - phase) * 2.4 * beamStrength,
            warm: k % 2 === 0,
          });
        }
      } else if (t < 50.25) {
        const cutU = M.smoothstep(49.35, 50.20, t);
        const fade = 1.0 - cutU;
        chargeProgress = Math.max(0, 1.0 - cutU * 1.6) * 0.55;
        muzzleChargeGlow = Math.max(0, 1.0 - cutU * 2.2) * 0.65;
        beamActive = fade > 0.03;
        beamStrength = fade;
        beamRadius = Math.max(0.14, Math.pow(fade, 0.85));
        beamStart = M.v3Lerp(beamOrigin, beamTarget, Math.pow(cutU, 1.2) * 0.90);
      }
      // Lingering cyan afterglow sparks drifting forward & scattering outward after cutoff!
      if (t >= 49.3 && t < 51.3) {
        const age = t - 49.3;
        for (let k = 0; k < 34; k++) {
          const baseFrac = (k + 0.5) / 34;
          const forwardFrac = Math.min(1.18, baseFrac + age * 0.28);
          const pt = M.v3Lerp(beamOrigin, beamTarget, forwardFrac);
          const spreadR = (10 + (k % 5) * 9) * (0.4 + age * 1.5);
          const ang = k * 2.3999 + age * 1.2;
          beamSparks.push({
            pos: [pt[0] + Math.cos(ang) * spreadR, pt[1] + Math.sin(ang) * spreadR, pt[2]],
            size: (2.2 + (k % 3) * 1.3) * Math.max(0.2, 1.0 - age / 2.0),
            intensity: Math.max(0, 1.0 - age / 2.0) * 2.2,
            warm: false,
          });
        }
      }
    }

    // --- ACTIVE PULSE BOLTS, TURRET 3D AIM, RECOIL & MUZZLE FLASHES ---
    const activePulseBolts = [];
    const pulseFlashes = [];
    const combatEngage = M.smoothstep(43.5, 46.5, t) * (1 - M.smoothstep(56.0, 62.0, t));
    const turretAngles = PULSE_TURRETS.map((tur, ti) => {
      const tgt = asteroidWorldPos(tur.side < 0 ? 2 : 3);
      const hoverBob = tur.hover ? Math.sin(tau * 3 + ti) * 4.5 : 0;
      const worldP = [flagshipPos[0] + tur.p[0], flagshipPos[1] + tur.p[1] + hoverBob, flagshipPos[2] + tur.p[2]];
      const d = M.v3Sub(tgt, worldP);
      const yaw = Math.atan2(d[0], d[2]) * combatEngage;
      const pitch = -Math.atan2(d[1], Math.hypot(d[0], d[2])) * combatEngage * 0.65;
      return { pos: worldP, yaw, pitch, hover: tur.hover, flash: 0, recoil: 0 };
    });

    for (const s of COMBAT.pulseShots) {
      if (t >= s.tFire - 0.14 && t <= s.tHit + 0.65) {
        const tur = turretAngles[s.turretIdx];
        const startPos = [
          tur.pos[0] + Math.sin(tur.yaw) * 36,
          tur.pos[1] + 7 - Math.sin(tur.pitch) * 32,
          tur.pos[2] + Math.cos(tur.yaw) * 36,
        ];
        const endPos = M.v3Add(asteroidWorldPos(s.targetIdx), s.aimOff);

        if (t < s.tFire) {
          const c = M.clamp((t - (s.tFire - 0.14)) / 0.14, 0, 1);
          tur.flash = Math.max(tur.flash, c * 0.75);
          pulseFlashes.push({ pos: startPos, scale: 9 + c * 15, intensity: c * 1.9, kind: 'muzzle_pulse' });
          continue;
        }
        if (t - s.tFire < 0.28) {
          const f = 1.0 - (t - s.tFire) / 0.28;
          tur.flash = Math.max(tur.flash, f);
          tur.recoil = Math.max(tur.recoil, Math.sin(f * Math.PI) * 5.0);
          pulseFlashes.push({ pos: startPos, scale: 15 + f * 24, intensity: f * 2.9, kind: 'muzzle_pulse' });
        }

        if (t <= s.tHit) {
          const u = (t - s.tFire) / Math.max(0.01, s.tHit - s.tFire);
          const pos = M.v3Lerp(startPos, endPos, u);
          const dir = M.v3Norm(M.v3Sub(endPos, startPos));
          activePulseBolts.push({ pos, dir, len: 98, rad: 6.2 });
        } else {
          const age = t - s.tHit;
          const fade = Math.max(0, 1.0 - age / 0.65);
          pulseFlashes.push({ pos: endPos, scale: 26 + age * 88, intensity: fade * 3.4, kind: 'impact_pulse' });
        }
      }
    }

    // --- ACTIVE CLOSE-ESCORT QUAD-CIWS TURRET TRACKING & DENSE TRACER STREAMS ---
    const activeTracers = [];
    const ciwsFlashes = [];
    for (const s of COMBAT.ciwsShots) {
      if (t >= s.tFire - 0.25 && t <= s.tHit + 0.45) {
        const es = escortStates[s.escortIdx];
        const mount = es.def.ciwsMounts[s.mountIdx];
        const mountWorld = [es.pos[0] + mount[0], es.pos[1] + mount[1], es.pos[2] + mount[2]];
        const endPos = M.v3Add(asteroidWorldPos(s.targetIdx), s.aimOff);
        const aimDir = M.v3Sub(endPos, mountWorld);
        // Slew active CIWS turret directly onto its target rock!
        es.ciwsAim[s.mountIdx] = Math.atan2(aimDir[0], aimDir[2]) - es.rot[1];
        if (t < s.tFire) continue;

        const dirN = M.v3Norm(aimDir);
        const startPos = M.v3Add(mountWorld, M.v3Scale(dirN, 20));
        if (t - s.tFire < 0.14) {
          const f = 1.0 - (t - s.tFire) / 0.14;
          es.ciwsFlash[s.mountIdx] = Math.max(es.ciwsFlash[s.mountIdx], f);
          ciwsFlashes.push({ pos: startPos, scale: 10 + f * 14, intensity: f * 3.1, kind: 'muzzle_ciws' });
        }
        if (t <= s.tHit) {
          const u = (t - s.tFire) / Math.max(0.01, s.tHit - s.tFire);
          const pos = M.v3Lerp(startPos, endPos, u);
          activeTracers.push({ pos, dir: dirN, len: 62, rad: 2.65 });
        } else {
          const age = t - s.tHit;
          const fade = Math.max(0, 1.0 - age / 0.45);
          ciwsFlashes.push({ pos: endPos, scale: 16 + age * 48, intensity: fade * 2.8, kind: 'impact_ciws' });
        }
      }
    }

    // --- ACTIVE VANGUARD 28 CURVED VOXEL MISSILES & LINGERING TRAILS ---
    const activeMissiles = [];
    const missileTrails = [];
    const missileFlashes = [];

    const evalMissilePoint = (ms, tm) => {
      const es = escortStates[ms.escortIdx];
      const launchPos = M.v3Add(es.pos, ms.localLaunch);
      const ejectEnd = [launchPos[0] + (ms.localLaunch[0] > 0 ? 18 : -18), launchPos[1] + 26, launchPos[2] + 22];
      if (tm <= ms.tIgnite) {
        const u = M.clamp((tm - ms.tLaunch) / Math.max(0.01, ms.tIgnite - ms.tLaunch), 0, 1);
        return M.v3Lerp(launchPos, ejectEnd, M.easeOutCubic(u));
      }
      const targetPos = M.v3Add(asteroidWorldPos(ms.targetIdx), ms.aimOff);
      const p0 = ejectEnd;
      const p1 = [p0[0] + ms.arcOut[0], p0[1] + ms.arcOut[1], p0[2] + ms.arcOut[2]];
      const p2 = [
        M.lerp(p1[0], targetPos[0], 0.55) + ms.arcOut[0] * 0.25,
        M.lerp(p1[1], targetPos[1], 0.55) + ms.arcOut[1] * 0.22,
        M.lerp(p1[2], targetPos[2], 0.65),
      ];
      const p3 = targetPos;
      const rawU = M.clamp((tm - ms.tIgnite) / Math.max(0.01, ms.tHit - ms.tIgnite), 0, 1);
      const u = Math.pow(rawU, 1.32);
      const iu = 1 - u;
      return [
        iu * iu * iu * p0[0] + 3 * iu * iu * u * p1[0] + 3 * iu * u * u * p2[0] + u * u * u * p3[0],
        iu * iu * iu * p0[1] + 3 * iu * iu * u * p1[1] + 3 * iu * u * u * p2[1] + u * u * u * p3[1],
        iu * iu * iu * p0[2] + 3 * iu * iu * u * p1[2] + 3 * iu * u * u * p2[2] + u * u * u * p3[2],
      ];
    };

    for (const ms of COMBAT.missiles) {
      if (t >= ms.tLaunch && t <= ms.tHit + 3.4) {
        if (t >= ms.tIgnite && t < ms.tIgnite + 0.36) {
          const f = 1.0 - (t - ms.tIgnite) / 0.36;
          missileFlashes.push({ pos: evalMissilePoint(ms, ms.tIgnite), scale: 18 + f * 22, intensity: f * 3.1, kind: 'ignite_missile' });
        }

        if (t < ms.tHit) {
          const pNow = evalMissilePoint(ms, t);
          const pNext = evalMissilePoint(ms, Math.min(ms.tHit, t + 0.04));
          const dir = M.v3Norm(M.v3Sub(pNext, pNow));
          activeMissiles.push({ pos: pNow, dir, ignited: t >= ms.tIgnite });
        } else {
          const age = t - ms.tHit;
          if (age < 1.15) {
            const fade = Math.pow(1.0 - age / 1.15, 1.65);
            missileFlashes.push({
              pos: evalMissilePoint(ms, ms.tHit),
              scale: 18 + age * 52,
              intensity: fade * 1.45,
              kind: 'impact_missile',
            });
          }
        }

        if (t > ms.tIgnite + 0.04) {
          const headT = Math.min(t, ms.tHit);
          const tailAge = 2.8;
          const tailT = Math.max(ms.tIgnite, t - tailAge);
          if (headT > tailT + 0.02) {
            const segs = 22;
            const pts = [];
            for (let k = 0; k <= segs; k++) {
              const frac = k / segs;
              const tk = M.lerp(headT, tailT, frac);
              const pt = evalMissilePoint(ms, tk);
              const agePt = Math.max(0, t - tk);
              const drift = agePt * 6.5;
              pts.push([
                pt[0] + Math.sin(ms.id * 3.1 + frac * 9.0) * drift,
                pt[1] + Math.cos(ms.id * 2.3 + frac * 7.0) * drift,
                pt[2] - agePt * 14.0,
              ]);
            }
            const postFade = t > ms.tHit ? Math.max(0, 1.0 - (t - ms.tHit) / 3.4) : 1.0;
            missileTrails.push({ pts, alpha: postFade * 0.88, width: 6.2 + (1 - postFade) * 9.5 });
          }
        }
      }
    }

    // 3D-Tilted Cleavage Shockwave Ripples when Hero/Medium Asteroids rupture (organic 3D planes, NEVER flat billboards!)
    const shockRings = [];
    const ringTilts = [
      M.v3Norm([0.35, 0.72, 0.58]),
      M.v3Norm([-0.42, 0.65, 0.63]),
      M.v3Norm([0.52, -0.58, 0.62]),
      M.v3Norm([-0.38, -0.68, 0.62]),
    ];
    for (const aIdx of [0, 1, 2, 3]) {
      const a = ASTEROIDS[aIdx];
      const dtS = t - a.shatterTime;
      if (dtS >= 0 && dtS < 1.45) {
        const u = dtS / 1.45;
        const pos = asteroidWorldPos(aIdx);
        shockRings.push({
          pos,
          dir: ringTilts[aIdx],
          scale: (aIdx <= 1 ? 38 : 22) + M.easeOutCubic(u) * (aIdx <= 1 ? 185 : 105),
          intensity: Math.pow(1.0 - u, 1.45) * (aIdx <= 1 ? 1.80 : 1.35),
          colorA: aIdx === 0 ? [0.55, 0.94, 1.0] : [1.0, 0.72, 0.30],
          colorB: aIdx === 0 ? [0.06, 0.56, 1.0] : [1.0, 0.24, 0.04],
        });
        // Secondary perpendicular tilted plasma wave on colossal hero ruptures!
        if (aIdx <= 1 && dtS > 0.12 && dtS < 1.25) {
          const u2 = (dtS - 0.12) / 1.13;
          shockRings.push({
            pos,
            dir: M.v3Norm([-ringTilts[aIdx][1], ringTilts[aIdx][0], 0.45]),
            scale: 28 + M.easeOutCubic(u2) * 145,
            intensity: Math.pow(1.0 - u2, 1.6) * 1.15,
            colorA: aIdx === 0 ? [0.42, 0.88, 1.0] : [1.0, 0.64, 0.22],
            colorB: aIdx === 0 ? [0.04, 0.48, 0.96] : [0.95, 0.18, 0.04],
          });
        }
      }
    }

    // Beam launch focusing shock-rings pulsing forward along barrel muzzle during beam fire!
    if (beamActive) {
      for (let r = 0; r < 4; r++) {
        const phase = ((t * 2.4 + r * 0.25) % 1.0);
        const dir = M.v3Norm(M.v3Sub(beamTarget, beamOrigin));
        const pos = M.v3Add(beamOrigin, M.v3Scale(dir, phase * 195));
        shockRings.push({
          pos,
          dir,
          scale: 25 + phase * 44,
          intensity: (1.0 - phase) * beamStrength * 2.4,
          colorA: [0.80, 0.98, 1.0],
          colorB: [0.10, 0.72, 1.0],
        });
      }
    }

    // Billowing Asteroid Impact Dust Clouds
    const dustPuffs = [];
    for (let aIdx = 0; aIdx < 8; aIdx++) {
      const a = ASTEROIDS[aIdx];
      const dtS = t - a.shatterTime;
      if (dtS >= -0.1 && dtS < 6.5) {
        const age = Math.max(0, dtS + 0.1);
        const pos = asteroidWorldPos(aIdx);
        const numPuffs = aIdx <= 1 ? 6 : 3;
        const baseRad = aIdx <= 1 ? 76 : (aIdx <= 3 ? 42 : 24);
        const fade = M.smoothstep(0, 0.35, age) * Math.pow(Math.max(0, 1.0 - age / 6.5), 1.35);
        const glow = Math.exp(-age * 0.9);
        for (let k = 0; k < numPuffs; k++) {
          const ang = k * 2.1 + aIdx * 1.7;
          const elev = ((k % 3) - 1) * 0.5;
          const drift = age * (14 + (k % 3) * 8);
          dustPuffs.push({
            pos: [
              pos[0] + Math.cos(ang) * drift,
              pos[1] + elev * drift,
              pos[2] + Math.sin(ang) * drift,
            ],
            scale: baseRad + age * (aIdx <= 1 ? 26 : 14),
            alpha: fade * (aIdx <= 1 ? 0.44 : 0.34),
            colorA: aIdx === 0
              ? [M.lerp(0.28, 0.65, glow), M.lerp(0.36, 0.88, glow), M.lerp(0.46, 1.0, glow)]
              : [M.lerp(0.34, 1.15, glow), M.lerp(0.30, 0.62, glow), M.lerp(0.28, 0.24, glow)],
            colorB: [0.14, 0.16, 0.22],
          });
        }
      }
    }

    return {
      t,
      tau,
      cam,
      spread,
      thrusterBoost,
      thrusterInnerBoost,
      thrusterOuterBoost,
      cruiseSpeed,
      flagshipPos,
      flagshipRot,
      flagshipShield,
      escortStates,
      turretAngles,
      asteroidStates,
      nextAsteroids,
      debrisParticles: COMBAT.debrisParticles,
      beam: {
        active: beamActive,
        origin: beamOrigin,
        start: beamStart,
        target: beamTarget,
        chargeProgress,
        muzzleChargeGlow,
        strength: beamStrength,
        radius: beamRadius,
        sparks: beamSparks,
      },
      activePulseBolts,
      pulseFlashes,
      activeTracers,
      ciwsFlashes,
      activeMissiles,
      missileTrails,
      missileFlashes,
      shockRings,
      dustPuffs,
      exteriorShuttles: cam.mode === 'exterior' ? evalExteriorShuttles(t) : [],
      hangarActors: cam.mode === 'hangar' ? evalHangarActors(t) : null,
      corePulse: 0.74 + 0.36 * Math.sin(t * 2.4) + 0.14 * Math.sin(t * 5.2),
    };
  }

  App.Scene = {
    TOTAL_DURATION,
    RUNS,
    ESCORTS,
    FLAGSHIP_ENGINES,
    PULSE_TURRETS,
    ASTEROIDS,
    evaluate,
  };
})(window.App);
