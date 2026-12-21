// ============================================================================
// 08_timeline_director.js
// Complete 78.0s Stateless Global Timeline:
//   - 41-Ship 3D Fleet Formation (1 Flagship + 20 Aegis Guards + 20 Lance Vanguards)
//   - 18 Active & Berthed Fleet Shuttles (28-voxel 1/40th scale craft)
//   - 4-Weapon Overlapping Assault & Jigsaw Voxel Asteroid Destruction
//   - Sequential Fleet-Wide Conformal Energy Shields & Propulsion Surge
//   - 4 Flagship Conceptual Interiors & Live Mechanical / 3D Holo Animations
//   - 8-Shot Collision-Verified Camera Choreography with Exact C1 Loop (78s == 0s)
// ============================================================================
(function (global) {
  'use strict';

  const SF = (global.StarFleet = global.StarFleet || {});
  const {
    createRNG, clamp, saturate, lerp, smoothstep, smootherstep,
    V3, M4, evalCatmullRom3, evalCatmullRomTangent3, evalTimedSpline3
  } = SF.Math;

  const LOOP_DURATION = 78.0;
  const TWO_PI = Math.PI * 2.0;

  // Export runs: 4 logical acts covering [0 .. 78.0s] on ONE shared global timeline!
  // Continuous camera shots smoothly cross 20.0s, 42.0s, and 63.0s without resetting.
  const EXPORT_RUNS = [
    { id: 'act1_fleet_scale',        start:  0.0, end: 20.0 },
    { id: 'act2_flagship_interiors', start: 20.0, end: 42.0 },
    { id: 'act3_asteroid_assault',   start: 42.0, end: 63.0 },
    { id: 'act4_shields_surge',      start: 63.0, end: 78.0 }
  ];

  class FleetDirector {
    constructor(assets) {
      this.assets = assets;
      this._initSpeedCurve();
      this._initFleetRoster();
      this._initShuttles();
      this._initAsteroidField();
      this._initCombatSchedule();
      this._initSpaceDust();
    }

    // ------------------------------------------------------------------------
    // 1. Periodic Fleet Forward Speed & Integrated Travel Lookup (0..78.0s)
    //    C2-continuous across t = 78.0s -> 0.0s (speed = 228 u/s, d/dt = 0)!
    // ------------------------------------------------------------------------
    _initSpeedCurve() {
      const N = 7800;
      this.travelLUT = new Float32Array(N + 1);
      let acc = 0;
      const dt = LOOP_DURATION / N;
      for (let i = 0; i <= N; i++) {
        this.travelLUT[i] = acc;
        const tMid = (i + 0.5) * dt;
        acc += this.getFleetSpeed(tMid) * dt;
      }
      this.totalLoopTravel = this.travelLUT[N];
    }

    getSurgeFactor(t) {
      const startDecay = 1.0 - smootherstep(0.0, 6.5, t);
      const endRise = smootherstep(67.5, 78.0, t);
      return saturate(startDecay + endRise);
    }

    getFleetSpeed(t) {
      const surge = this.getSurgeFactor(t);
      return lerp(42.0, 228.0, surge);
    }

    getTravelDistance(t) {
      const tc = clamp(t, 0, LOOP_DURATION);
      const f = (tc / LOOP_DURATION) * 7800;
      const i = Math.min(7799, Math.floor(f));
      const frac = f - i;
      return lerp(this.travelLUT[i], this.travelLUT[i + 1], frac);
    }

    // ------------------------------------------------------------------------
    // 2. 41-Ship 3D Fleet Formation (1 Flagship + 20 Guards + 20 Vanguards)
    //    Every escort maintains >= 55 voxels shield-to-shield clearance from
    //    Flagship (176x126x622) and neighbors across all t in [0..78s]!
    // ------------------------------------------------------------------------
    _initFleetRoster() {
      const ships = [];

      // #0: Sovereign Flagship at center of 3D armada
      ships.push({
        id: 0,
        type: 'flagship',
        basePos: [0, 0, 0],
        spreadVec: [0, 0, 0],
        bobAmp: [1.4, 2.0, 1.0],
        bobFreq: [1, 1, 1],
        phase: 0.0,
        shieldStart: 63.0
      });

      // 20 Close-Defense "Aegis Guard" Escorts (flanking, dorsal/ventral & multi-layer rear columns)
      const guardCoords = [
        // Hero close flankers (#1..#4)
        [-268,  26,  295], // #1 (guardIdx 0): Port fore-flank foreground passer at t=0..3s & CIWS shooter!
        [-315, 102, -135], // #2 (guardIdx 1): Port upper-mid escort
        [ 275,  22,  185], // #3 (guardIdx 2): Starboard hero CIWS shooter in Shot 7!
        [ 425, -62,  235], // #4 (guardIdx 3): Starboard lower CIWS shooter in Shot 7!
        // Mid & Aft 3D echelons (staggered X, Y, Z for rich mutual occlusion & plume perspective)
        [-475, -88,  -90],
        [ 455,  98,  -45],
        [-285, -136,-395],
        [ 295, -124,-365],
        [-565,  52, -430],
        [ 575, -42, -460],
        [-365, 152, -650],
        [ 395, 142, -690],
        [-710, -96, -735],
        [ 725,  76, -805],
        [-235,  64, -920],
        [ 265, -72, -960],
        [-545, -146,-1120],
        [ 560, 122, -1180],
        [-325, -48, -1320],
        [ 355,  68, -1380]
      ];

      for (let i = 0; i < guardCoords.length; i++) {
        const bp = guardCoords[i];
        const distNorm = saturate((700 - bp[2]) / 2150);
        ships.push({
          id: ships.length,
          type: 'guard',
          guardIdx: i,
          basePos: bp,
          spreadVec: [Math.sign(bp[0]) * (42 + Math.abs(bp[0]) * 0.13), bp[1] * 0.15, 14],
          bobAmp: [4.2, 5.2, 3.0],
          bobFreq: [2, 3, 2],
          phase: i * 0.87 + 0.4,
          shieldStart: 64.05 + distNorm * 3.8 + (i % 3) * 0.20
        });
      }

      // 20 "Lance Vanguard" Missile Cruisers (forward spearhead & wide outer wings)
      const vanguardCoords = [
        [-365,  92,  825], // VG #0 (ship 21): High port spearhead (clear of Shot 8 camera & Bridge vista!)
        [ 265, -28,  435], // VG #1 (ship 22): Close Starboard Hero Missile Shooter A in Shot 7!
        [-455,  22,  920], // VG #2 (ship 23): Port forward spearhead
        [ 435,  24,  345], // VG #3 (ship 24): Starboard Wing Hero Missile Shooter B in Shot 7!
        [-165, 148, 1010], // VG #4 (ship 25): High dorsal forward vanguard
        [ 355,-108,  635], // VG #5 (ship 26): Lower Starboard Hero Missile Shooter C (clear of Flagship & Guard shields!)
        // Outer forward & lateral sweeping wings
        [-690,  86,  590],
        [ 615, -72,  635],
        [-845, -48,  410],
        [ 815,  96,  475],
        [-605, -152, 265],
        [ 635, 158,  315],
        [-995,  38,  125],
        [1020, -64,  175],
        [-755, 178,  855],
        [ 735, -148, 895],
        [-345, -138,1115],
        [ 365, 136,  985],
        [-890, 118, -165],
        [ 915, -112,-195]
      ];

      for (let i = 0; i < vanguardCoords.length; i++) {
        const bp = vanguardCoords[i];
        const distNorm = saturate((Math.abs(bp[0]) + Math.abs(bp[2] - 420)) / 1950);
        ships.push({
          id: ships.length,
          type: 'vanguard',
          vanguardIdx: i,
          basePos: bp,
          spreadVec: [Math.sign(bp[0]) * (52 + Math.abs(bp[0]) * 0.15), bp[1] * 0.17, 26],
          bobAmp: [4.8, 5.8, 3.8],
          bobFreq: [2, 2, 1],
          phase: i * 1.13 + 1.7,
          shieldStart: 63.95 + distNorm * 3.9 + (i % 4) * 0.19
        });
      }

      this.ships = ships;
    }

    getCombatSpread(t) {
      // Pre-combat lateral expansion (t = 37.5..44.5), hold during combat, reform (t = 59.5..65.5)
      return smootherstep(37.5, 44.5, t) * (1.0 - smootherstep(59.5, 65.5, t));
    }

    evalShipState(ship, t) {
      const ang1 = TWO_PI * ship.bobFreq[0] * (t / LOOP_DURATION) + ship.phase;
      const ang2 = TWO_PI * ship.bobFreq[1] * (t / LOOP_DURATION) + ship.phase * 1.37;
      const ang3 = TWO_PI * ship.bobFreq[2] * (t / LOOP_DURATION) + ship.phase * 0.73;

      const spread = this.getCombatSpread(t);
      const surge = this.getSurgeFactor(t);

      // Forward surge differential: outer escorts surge slightly ahead in layered depth
      const surgeZ = (ship.type === 'flagship' ? 0 : (ship.type === 'vanguard' ? 20 : 12)) * Math.sin(surge * Math.PI);

      const x = ship.basePos[0] + ship.spreadVec[0] * spread + Math.sin(ang1) * ship.bobAmp[0];
      const y = ship.basePos[1] + ship.spreadVec[1] * spread + Math.cos(ang2) * ship.bobAmp[1];
      const z = ship.basePos[2] + ship.spreadVec[2] * spread + Math.sin(ang3) * ship.bobAmp[2] + surgeZ;

      const spreadDeriv = (smoothstep(37.5, 41.0, t) * (1 - smoothstep(41.0, 44.5, t)))
                        - (smoothstep(59.5, 62.5, t) * (1 - smoothstep(62.5, 65.5, t)));
      const sideSign = Math.sign(ship.basePos[0]);
      const yaw   = (ship.type === 'flagship' ? 0.003 : 0.017) * Math.cos(ang1) + sideSign * spreadDeriv * 0.045;
      const pitch = (ship.type === 'flagship' ? 0.002 : 0.013) * Math.sin(ang2);
      const roll  = (ship.type === 'flagship' ? -0.004 : -0.030) * Math.cos(ang1) - sideSign * spreadDeriv * 0.14;

      // Shield state (seamless across t = 78.0 -> 0.0!)
      let shieldInflate = 1.0;
      let shieldWaveZ = -2.0;
      let shieldIntensity = 0.0;
      let hullShieldReflect = 0.0;

      if (t >= ship.shieldStart) {
        const dtS = t - ship.shieldStart;
        const dur = ship.type === 'flagship' ? 3.2 : 1.9;
        const p = saturate(dtS / dur);
        shieldInflate = lerp(0.76, 1.0, smoothstep(0.0, 0.44, p));
        shieldWaveZ = lerp(1.05, -1.28, smoothstep(0.0, 0.96, p));
        shieldIntensity = lerp(0.0, 0.74, smoothstep(0.0, 0.18, p)) * lerp(1.22, 0.68 / 0.74, smoothstep(0.5, 1.0, p));
        if (p > 0.02 && p < 0.98) {
          hullShieldReflect = Math.sin(p * Math.PI) * 1.35;
        }
      } else if (t < 5.8) {
        // Opening continuation: shield residual glow naturally thins out over t = 0..5.6s!
        shieldInflate = 1.0;
        shieldWaveZ = -2.0;
        shieldIntensity = 0.68 * (1.0 - smootherstep(0.0, 5.6, t));
      }

      return {
        pos: [x, y, z],
        yaw, pitch, roll,
        surge,
        shieldInflate,
        shieldWaveZ,
        shieldIntensity,
        hullShieldReflect
      };
    }

    // ------------------------------------------------------------------------
    // 3. 18 Fleet Shuttles (Berthed, Launching/Recovering & Hull-Skimming Loops)
    // ------------------------------------------------------------------------
    _initShuttles() {
      const hangarBerths = this.assets.throughHangar.berths;
      // Include deep continuation bay berths (indices 8, 9) for deep perspective scale!
      this.parkedShuttleBerths = [
        hangarBerths[0], hangarBerths[2], hangarBerths[4], hangarBerths[6],
        hangarBerths[8], hangarBerths[10], hangarBerths[11], hangarBerths[12]
      ].filter(Boolean);

      // Closed periodic 3D hull-skimming loops around the Flagship (24-48 voxels clear of armor!)
      this.hullShuttleLoops = [
        // Loop 0: Skims Port Flank -> Twin-Tine Bow -> Dorsal Spine -> Stern -> Port Mouth
        {
          cycles: 1, phase: 0.12,
          pts: [
            [-176,  14, -260], [-166,  18,   40], [-114,  28,  340], [   0,  38,  525],
            [ 102,  58,  260], [  92,  68,  -60], [ 100,  54, -380], [   0,  52, -545],
            [-164,  10, -440]
          ]
        },
        // Loop 1: Wingman shuttle trailing Loop 0
        {
          cycles: 1, phase: 0.155,
          pts: [
            [-188,   6, -260], [-178,  10,   40], [-128,  20,  340], [ -16,  32,  540],
            [  88,  52,  260], [  80,  64,  -60], [  88,  50, -380], [ -14,  46, -552],
            [-174,   4, -440]
          ]
        },
        // Loop 2: Ventral Reactor Rib-Cage Skimmer (visible during Shot 1 belly pass!)
        {
          cycles: 2, phase: 0.92,
          pts: [
            [-158, -48, -320], [-118, -76,  -60], [-108, -56,  240], [   0, -34,  535],
            [ 136,  -8,  220], [ 172,   6, -160], [ 148, -34, -460], [   0, -72, -515]
          ]
        },
        // Loop 3: Dorsal Pulse-Turret Canyon Runner (2 brisk cycles per 78s)
        {
          cycles: 2, phase: 0.45,
          pts: [
            [ -36,  70, -40], [ -34,  66, 180], [ -44,  50, 445], [  44,  50, 445],
            [  34,  66, 180], [  36,  70, -40], [  86,  86,-220], [ -86,  86,-220]
          ]
        },
        // Loop 4: Port Fore-Flank & Hangar Escort (2 cycles, visible at t=0..5s!)
        {
          cycles: 2, phase: 0.24,
          pts: [
            [-172,   6, -220], [-232,  18,  -60], [-212,  32,  195], [-156,  24,  330],
            [-158, -16,   85], [-192, -28, -120], [-218, -14, -335], [-182,  -2, -295]
          ]
        },
        // Loop 5: Starboard Outrigger Pod & Citadel Escort
        {
          cycles: 1, phase: 0.58,
          pts: [
            [ 166,  46, -280], [ 160,  80,  -60], [ 158,  76,  140], [  92,  56,  385],
            [ -82,  56,  385], [-156,  78,  110], [-152,  86, -160], [   0, 122, -210]
          ]
        }
      ];

      // Hero Shot-2 Inbound Shuttle (flies ahead of camera through Port Mouth & down Hangar!)
      this.heroInboundKeys = [
        [10.5, -186, -16, -505],
        [13.5, -164,  -1, -320],
        [15.8, -124,   1, -212],
        [17.8,  -75,  -2, -112],
        [20.4,  -73,  -4,    4],
        [23.8,  -45, -11,   54]
      ];

      // Hero Shot-2 Outbound Shuttle A (undocks from deep bay -> glides aft past camera on right -> banks out Port Mouth!)
      this.heroOutboundKeys = [
        [15.2,  -38, -11,   28],
        [17.6,  -54,   6,  -18],
        [20.2,  -55,   7, -142],
        [22.2, -142,   6, -235],
        [24.6, -245,  20, -315]
      ];

      // Hero Shot-2 Outbound Shuttle B (lifts off mid-berth at t=18s and flies deeper forward through Second Portal!)
      this.heroDeepLaunchKeys = [
        [16.0,  -98, -11,  -84],
        [18.5,  -84,  -5,  -62],
        [21.0,  -66,  -2,   22],
        [23.8,  -66,   0,  104]
      ];
    }

    // ------------------------------------------------------------------------
    // 4. Voxel Asteroid Field & 4-Weapon Combat Schedule
    // ------------------------------------------------------------------------
    _initAsteroidField() {
      const rng = createRNG(202611);
      // Base cluster Z0 at t = 0.0s: sits at Z = +3460 so at t=45.2s it arrives at Z ~ +960,
      // and during the t=68..76s surge it sweeps >1.4km astern (Z ~ -1400), completely behind forward-looking t=0 camera!
      this.clusterBaseZ = 3460;

      // 7 Hero Destructible Asteroids:
      this.heroAsteroids = [
        { id: 0, assetIdx: 0, offset: [  72,  26,   35], mode: 'beam_pulse',      hitStart: 45.35, cleaveTime: 47.05 },
        { id: 1, assetIdx: 1, offset: [-115,  92,  -15], mode: 'pulse_barrage',   hitStart: 46.75, cleaveTime: 47.15 },
        { id: 2, assetIdx: 2, offset: [ 305,  42,  295], mode: 'missile_shatter', hitStart: 56.85, cleaveTime: 57.30 },
        { id: 3, assetIdx: 3, offset: [ 245, -54,  375], mode: 'missile_shatter', hitStart: 57.85, cleaveTime: 58.30 },
        { id: 4, assetIdx: 4, offset: [ 335,  14,   35], mode: 'ciws_shred',      hitStart: 51.95, cleaveTime: 52.35 },
        { id: 5, assetIdx: 5, offset: [ 425, -34,  105], mode: 'ciws_shred',      hitStart: 52.90, cleaveTime: 53.30 },
        { id: 6, assetIdx: 6, offset: [-265, -18,   15], mode: 'ciws_shred',      hitStart: 52.40, cleaveTime: 52.80 }
      ];

      // Pre-generate deterministic Small Voxel Shard bursts for each Hero Asteroid!
      this.shardBursts = [];
      const numArch = this.assets.shardArchetypes.length;
      for (const ha of this.heroAsteroids) {
        const count = ha.mode === 'beam_pulse' ? 56 : (ha.mode === 'missile_shatter' ? 46 : 32);
        for (let i = 0; i < count; i++) {
          const th = rng() * TWO_PI;
          const ph = Math.acos(2 * rng() - 1);
          const spd = 22 + rng() * 72;
          this.shardBursts.push({
            parentId: ha.id,
            archIdx: i % numArch,
            spawnTime: ha.cleaveTime + (rng() - 0.3) * (ha.mode === 'missile_shatter' ? 0.35 : 1.1),
            localOrigin: [(rng() - 0.5) * 34, (rng() - 0.5) * 30, (rng() - 0.5) * 34],
            vel: [
              Math.sin(ph) * Math.cos(th) * spd,
              Math.cos(ph) * spd,
              Math.sin(ph) * Math.sin(th) * spd
            ],
            spin: [(rng() - 0.5) * 6.5, (rng() - 0.5) * 6.5, (rng() - 0.5) * 6.5]
          });
        }
      }

      // 24 Intact Surrounding Voxel Asteroids (near, mid, far occlusion & parallax!)
      this.intactAsteroids = [];
      const fixedIntact = [
        [ 510,  118,   95, 0], [-385,  138,  145, 1], [ 585, -115,  -75, 0],
        [-515,  -98,  -35, 1], [  35,  210,  195, 2], [ 405,  180, -185, 2],
        [ 660,   28, -335, 1], [-595,   68, -315, 2], [ 175, -178,  115, 2],
        [-165, -168,  -85, 3], [ 515,  -48, -435, 3], [-440,  145, -455, 3],
        [ 265,  165,  420, 1], [-285, -145,  380, 2]
      ];
      for (let i = 0; i < fixedIntact.length; i++) {
        const f = fixedIntact[i];
        this.intactAsteroids.push({
          offset: [f[0], f[1], f[2]],
          archIdx: f[3],
          rot0: [rng() * TWO_PI, rng() * TWO_PI, rng() * TWO_PI],
          rotCycles: [i % 2 === 0 ? 1 : -1, (i % 3) - 1, 1]
        });
      }
      for (let i = 0; i < 10; i++) {
        const side = (i % 2 === 0) ? 1 : -1;
        this.intactAsteroids.push({
          offset: [
            side * (480 + rng() * 540),
            (rng() - 0.5) * 440,
            (rng() - 0.5) * 960
          ],
          archIdx: 3 + (i % 3),
          rot0: [rng() * TWO_PI, rng() * TWO_PI, rng() * TWO_PI],
          rotCycles: [1, -1, i % 2]
        });
      }
    }

    getClusterWorldZ(t, passIndex) {
      const travel = this.getTravelDistance(t);
      return this.clusterBaseZ + passIndex * this.totalLoopTravel - travel;
    }

    getHeroAsteroidBaseWorldPos(heroIdx, t) {
      const ha = this.heroAsteroids[heroIdx];
      const cz = this.getClusterWorldZ(t, 0);
      return [ha.offset[0], ha.offset[1], cz + ha.offset[2]];
    }

    // ------------------------------------------------------------------------
    // 5. Pre-Scheduled Deterministic 4-Weapon Projectiles (Pulse, CIWS, Missiles)
    // ------------------------------------------------------------------------
    _initCombatSchedule() {
      const rng = createRNG(88421);

      // --- A. Flagship 16 Pulse Turrets (12 Hull + 4 Floating Pods) ---
      // Grouped 3-bolt strings ("短促聚光后分组送出一串串能量弹") with adjacent half-beat stagger!
      this.pulseShots = [];
      const totalTurrets = 16;
      const burstInterval = 1.24;
      for (let ti = 0; ti < totalTurrets; ti++) {
        // Adjacent turrets offset by an exact half-beat (0.62s)!
        const halfBeat = (ti % 2) * (burstInterval * 0.5) + Math.floor(ti / 4) * 0.07;
        const targetHeroIdx = (ti % 3 === 0) ? 0 : 1;
        for (let burst = 0; burst < 4; burst++) {
          const tBurstStart = 46.25 + burst * burstInterval + halfBeat;
          if (tBurstStart > 51.75) continue;
          const jitterBase = [
            (rng() - 0.5) * 32,
            (targetHeroIdx === 0 ? 28 : 4) + (rng() - 0.5) * 24,
            (rng() - 0.5) * 24
          ];
          // Send a string of 3 condensed energy bolts per burst!
          for (let k = 0; k < 3; k++) {
            const barrelIdx = k % 2;
            const tf = tBurstStart + k * 0.115;
            const flightDur = 0.58 + (rng() - 0.5) * 0.04;
            this.pulseShots.push({
              turretIdx: ti,
              barrelIdx,
              isFirstInBurst: (k === 0),
              targetHeroIdx,
              tFire: tf,
              tHit: tf + flightDur,
              targetJitter: [
                jitterBase[0] + (k - 1) * 4.5,
                jitterBase[1] + (rng() - 0.5) * 6.0,
                jitterBase[2] + (rng() - 0.5) * 6.0
              ]
            });
          }
        }
      }

      // --- B. Aegis Guard Rapid-Fire CIWS Point-Defense Bursts (t = 51.60 .. 56.75s) ---
      // Guards #3 (ship 3), #4 (ship 4), and #1 (ship 1) shred Asteroids #4, #5, #6!
      this.ciwsBursts = [
        { shipIdx: 3, sponsonIndices: [0, 1, 2, 3], targetHeroIdx: 4, tStart: 51.60, tEnd: 56.45 },
        { shipIdx: 4, sponsonIndices: [0, 1, 3, 5], targetHeroIdx: 5, tStart: 52.30, tEnd: 56.75 },
        { shipIdx: 1, sponsonIndices: [0, 1, 4, 5], targetHeroIdx: 6, tStart: 51.90, tEnd: 56.15 }
      ];

      // --- C. Lance Vanguard 42-Missile Curved-Spline Salvo (t = 53.00 .. 59.15s) ---
      // Vanguards #1 (ship 22), #3 (ship 24), #5 (ship 26) ripple-launch 14 missiles each!
      this.missiles = [];
      const shooterShipIndices = [22, 24, 26];
      for (let s = 0; s < shooterShipIndices.length; s++) {
        const shipIdx = shooterShipIndices[s];
        for (let c = 0; c < 14; c++) {
          const cellIdx = c % 16;
          const tLaunch = 53.00 + s * 0.38 + c * 0.125;
          const targetHeroIdx = (c + s) % 2 === 0 ? 2 : 3;
          const flightTime = 2.60 + (c % 4) * 0.22 + rng() * 0.18;
          const sideSign = (cellIdx < 8) ? -1 : 1;
          this.missiles.push({
            shipIdx,
            cellIdx,
            targetHeroIdx,
            tLaunch,
            tIgnite: tLaunch + 0.28, // Cold-gas clear of launch cell -> motor ignition!
            tHit: tLaunch + flightTime,
            arcApexOffset: [
              sideSign * (68 + rng() * 78),
              48 + (c % 3) * 28 + (rng() - 0.5) * 32,
              108 + rng() * 62
            ],
            targetOffset: [
              (rng() - 0.5) * 36,
              (rng() - 0.5) * 32,
              (rng() - 0.5) * 32
            ],
            seed: rng() * 10.0
          });
        }
      }
    }

    evalMissilePos(out, m, tau) {
      const shipState = this.evalShipState(this.ships[m.shipIdx], m.tLaunch);
      const cellLocal = this.assets.lanceVanguard.launchCells[m.cellIdx].pos;
      const p0 = [
        shipState.pos[0] + cellLocal[0],
        shipState.pos[1] + cellLocal[1],
        shipState.pos[2] + cellLocal[2]
      ];
      // Phase 1: Cold-gas upward/outward ejection clearance before motor ignition
      const p1 = [
        p0[0] + Math.sign(cellLocal[0]) * 18,
        p0[1] + 23,
        p0[2] + 24
      ];
      if (tau <= m.tIgnite) {
        const u = saturate((tau - m.tLaunch) / (m.tIgnite - m.tLaunch));
        const ease = u * (2.0 - u);
        return V3.lerp(out, p0, p1, ease);
      }

      // Phase 2: Accelerating multi-layered 3D curved cubic Bezier into target asteroid!
      const uRaw = saturate((tau - m.tIgnite) / (m.tHit - m.tIgnite));
      const u = clamp(0.30 * uRaw + 0.70 * uRaw * uRaw, 0, 1);

      const targBase = this.getHeroAsteroidBaseWorldPos(m.targetHeroIdx, m.tHit);
      const p3 = [
        targBase[0] + m.targetOffset[0],
        targBase[1] + m.targetOffset[1],
        targBase[2] + m.targetOffset[2]
      ];
      const p2 = [
        lerp(p1[0], p3[0], 0.45) + m.arcApexOffset[0],
        lerp(p1[1], p3[1], 0.45) + m.arcApexOffset[1],
        lerp(p1[2], p3[2], 0.42) + m.arcApexOffset[2]
      ];
      const c1 = [p1[0] + Math.sign(cellLocal[0]) * 30, p1[1] + 28, p1[2] + 95];

      const om = 1.0 - u;
      const b0 = om * om * om;
      const b1 = 3.0 * om * om * u;
      const b2 = 3.0 * om * u * u;
      const b3 = u * u * u;

      out[0] = b0 * p1[0] + b1 * c1[0] + b2 * p2[0] + b3 * p3[0];
      out[1] = b0 * p1[1] + b1 * c1[1] + b2 * p2[1] + b3 * p3[1];
      out[2] = b0 * p1[2] + b1 * c1[2] + b2 * p2[2] + b3 * p3[2];
      return out;
    }

    // ------------------------------------------------------------------------
    // 6. Periodic 3D Space Parallax Dust Motes (exact 4x wrap per 78.0s loop!)
    // ------------------------------------------------------------------------
    _initSpaceDust() {
      const rng = createRNG(55109);
      this.spaceMotes = [];
      this.dustWrapZ = this.totalLoopTravel / 4.0;
      for (let i = 0; i < 480; i++) {
        this.spaceMotes.push({
          x: (rng() - 0.5) * 1900,
          y: (rng() - 0.5) * 1100,
          z0: rng() * this.dustWrapZ,
          size: 0.85 + rng() * 2.15,
          bright: 0.35 + rng() * 0.65
        });
      }
    }

    // ------------------------------------------------------------------------
    // 7. 8-Shot Collision-Verified Camera Program (0.0s .. 78.0s)
    //    Returns { mode, pos, target, up, fovDeg }
    // ------------------------------------------------------------------------
    evalCamera(t) {
      const pos = [0, 0, 0];
      const target = [0, 0, 0];
      let up = [0, 1, 0];
      let fovDeg = 50.0;
      let mode = 'exterior';

      // Periodic subtle camera roll weight for exterior shots (matches identically at t=0 and t=78!)
      const periodicBank = -0.035 * Math.sin(TWO_PI * (t / LOOP_DURATION) * 3.0);

      if (t < 11.5) {
        // ====================================================================
        // SHOT 1 (0.0s .. 11.5s): Unbroken Local-to-Colossal Scale Reveal!
        // Foreground Guard #1 & Shuttles -> Flagship Twin-Tine Bow -> Low dive
        // under 14 glowing Ventral Reactor Rib Arches & Port Hangar Mouth ->
        // Wide sweeping climb past the 7 Stern Nozzles revealing the entire
        // 1120-voxel Flagship + 41-ship 3D Armada!
        // ====================================================================
        const posKeys = [
          [-3.6, -415,  66,  225], // Virtual pre-key matching Shot 8's exact t=74.4s key!
          [ 0.0, -345,  38,   95],
          [ 3.4, -236, -24,  112],
          [ 6.6, -198, -58, -165],
          [ 9.2, -335,  18, -585],
          [11.5, -485, 112, -885]
        ];
        const lookKeys = [
          [-3.6,   10,  14,  325], // Virtual pre-key matching Shot 8's exact t=74.4s target!
          [ 0.0,   25,  12,  435],
          [ 3.4,   12,  -8,  285],
          [ 6.6,   18, -18,   45],
          [ 9.2,   15,   8, -110],
          [11.5,   35,  12,  -45]
        ];
        evalTimedSpline3(pos, posKeys, t);
        evalTimedSpline3(target, lookKeys, t);
        fovDeg = lerp(50.0, 54.0, smootherstep(1.2, 10.8, t));
        up = [periodicBank, 1.0, 0.0];
      } else if (t < 23.5) {
        // ====================================================================
        // SHOT 2 (11.5s .. 23.5s, crosses 20.0s export boundary continuously!):
        // Close fly-under of Flagship's 7 blazing Stern Nozzles -> skim forward
        // with Shuttles -> enter OBLIQUELY through the 132x42 Port Hangar Mouth
        // -> cruise down the 436-voxel Longitudinal Hangar through 2nd Portal!
        // ====================================================================
        const posKeys = [
          [11.5, -248, -34, -635],
          [13.8, -198, -10, -450],
          [15.8, -164,   2, -292],
          [17.4, -124,   3, -222],
          [19.3,  -70,   2, -148],
          [21.5,  -68,   2,  -42],
          [23.5,  -68,   3,   44]
        ];
        const lookKeys = [
          [11.5,    2,  -2, -495],
          [13.8,  -78,   4, -308],
          [15.8, -108,   2, -210],
          [17.4,  -68,   1, -132],
          [19.3,  -68,   1,  -12],
          [21.5,  -68,   2,   72],
          [23.5,  -68,   3,  118]
        ];
        evalTimedSpline3(pos, posKeys, t);
        evalTimedSpline3(target, lookKeys, t);
        fovDeg = lerp(54.0, 58.0, smoothstep(16.0, 19.5, t));
      } else if (t < 30.5) {
        // ====================================================================
        // SHOT 3 (23.5s .. 30.5s): Interior #2 — 264x280x264 Power Core Atrium!
        // Close pass beside massive rotating ring collars -> ascending wide
        // pullback across the open chasm revealing 5-6 stacked levels & veined core!
        // ====================================================================
        mode = 'atrium';
        const posKeys = [
          [23.5,  56, -54, -22],
          [25.7,  64, -10,  38],
          [28.2,  52,  52,  62],
          [30.5,  24,  78,  64]
        ];
        const lookKeys = [
          [23.5,   4, -26,   2],
          [25.7,  -4,  -6,  -4],
          [28.2,  -6, -12,  -8],
          [30.5,  -8, -18, -10]
        ];
        evalTimedSpline3(pos, posKeys, t);
        evalTimedSpline3(target, lookKeys, t);
        fovDeg = lerp(58.0, 62.0, smoothstep(24.5, 29.5, t));
      } else if (t < 36.8) {
        // ====================================================================
        // SHOT 4 (30.5s .. 36.8s): Interior #3 — 384-Voxel Energy Corridor!
        // Weaves past open-cored lateral loading towers, clamping twin-tine jaws
        // & marching voxel energy blocks toward the blazing convergence cavity!
        // ====================================================================
        mode = 'corridor';
        const posKeys = [
          [30.5,  -6,  4, -172],
          [32.5,   6,  5,  -76],
          [34.7,  -5,  3,   28],
          [36.8,   0,  3,  134]
        ];
        const lookKeys = [
          [30.5,   6, -2,  -78],
          [32.5,  -5, -1,   32],
          [34.7,   3,  1,  162],
          [36.8,   0,  2,  218]
        ];
        evalTimedSpline3(pos, posKeys, t);
        evalTimedSpline3(target, lookKeys, t);
        fovDeg = 58.0;
      } else if (t < 43.2) {
        // ====================================================================
        // SHOT 5 (36.8s .. 43.2s, crosses 42.0s export boundary continuously!):
        // Interior #4 — 138x140x64 Wide Command Bridge!
        // Sweeps past foreground console/display across the wide terraced hall
        // & live 3D Voxel Fleet Hologram toward the panoramic forward window!
        // ====================================================================
        mode = 'bridge';
        const bo = this.assets.flagship.bridgeOrigin; // [0, 76, 42]
        const localPosKeys = [
          [36.8, -44, 10, -48],
          [39.2, -23,  8, -22],
          [41.5,  -9,  7,  10],
          [43.2,   0,  7,  42]
        ];
        const localLookKeys = [
          [36.8,   4,  2,   6],
          [39.2,   6,  3,  28],
          [41.5,   6,  1, 165],
          [43.2,   4, -4, 460]
        ];
        evalTimedSpline3(pos, localPosKeys, t);
        evalTimedSpline3(target, localLookKeys, t);
        pos[0] += bo[0]; pos[1] += bo[1]; pos[2] += bo[2];
        target[0] += bo[0]; target[1] += bo[1]; target[2] += bo[2];
        fovDeg = 56.0;
      } else if (t < 51.5) {
        // ====================================================================
        // SHOT 6 (43.2s .. 51.5s): Assault Part 1 — Flagship Main Beam + Pulse!
        // Match-cuts forward from Bridge window onto the Twin-Tine Bow: all 10
        // sequential barrel capacitor chambers ignite -> plasma sphere condenses
        // -> Main Beam & 16 staggered Pulse Turrets cleave Asteroids #1 & #2!
        // ====================================================================
        const posKeys = [
          [43.2,  -24,  88,  245],
          [45.3,  -42,  94,  320],
          [48.6, -175,  88,  510],
          [51.5, -135,  68,  635]
        ];
        const lookKeys = [
          [43.2,    4,   6,  510],
          [45.3,   28,  12,  720],
          [48.6,   52,  22,  855],
          [51.5,   68,  18,  860]
        ];
        evalTimedSpline3(pos, posKeys, t);
        evalTimedSpline3(target, lookKeys, t);
        fovDeg = 54.0;
      } else if (t < 62.5) {
        // ====================================================================
        // SHOT 7 (51.5s .. 62.5s): Assault Part 2 — Aegis Guard Rapid CIWS
        // -> Lance Vanguard 42-Missile Curved Salvo -> Multi-Scale Voxel Shatter!
        // ====================================================================
        const posKeys = [
          [51.5,  225,  56,  155],
          [54.2,  210,  66,  275],
          [57.4,  155,  58,  465],
          [60.2,  136,  52,  575],
          [62.5,  162,  76,  605]
        ];
        const lookKeys = [
          [51.5,  355,   8,  430],
          [54.2,  345,  12,  585],
          [57.4,  275,   6,  785],
          [60.2,  272,  -8,  760],
          [62.5,  245, -10,  685]
        ];
        evalTimedSpline3(pos, posKeys, t);
        evalTimedSpline3(target, lookKeys, t);
        fovDeg = 54.0;
      } else {
        // ====================================================================
        // SHOT 8 (62.5s .. 78.0s, crosses 63.0s boundary AND joins Shot 1 at 78.0s
        // with EXACT C1 position, velocity, FOV & up-vector continuity!):
        // Flagship shield ignites -> 40 escorts cascade shields in 3D depth ->
        // Fleet thrusters surge & accelerate forward past trailing debris!
        // ====================================================================
        const posKeys = [
          [62.5,  175,  96,  610],
          [66.2,  -55, 148,  835],
          [70.2, -465, 108,  560],
          [74.4, -415,  66,  225],
          [78.0, -345,  38,   95], // EXACT Shot 1 t=0.0s position!
          [81.4, -236, -24,  112]  // Virtual post-key matching Shot 1's exact t=3.4s key!
        ];
        const lookKeys = [
          [62.5,  -10,  12,  165],
          [66.2,    0,   4,   15],
          [70.2,  -25,  10,   95],
          [74.4,   10,  14,  325],
          [78.0,   25,  12,  435], // EXACT Shot 1 t=0.0s target!
          [81.4,   12,  -8,  285]  // Virtual post-key matching Shot 1's exact t=3.4s target!
        ];
        evalTimedSpline3(pos, posKeys, t);
        evalTimedSpline3(target, lookKeys, t);
        fovDeg = lerp(53.0, 50.0, smootherstep(71.0, 77.5, t));
        up = [periodicBank * smootherstep(72.0, 77.5, t), 1.0, 0.0];
      }

      V3.normalize(up, up);
      return { mode, pos, target, up, fovDeg };
    }
  }

  SF.LOOP_DURATION = LOOP_DURATION;
  SF.EXPORT_RUNS = EXPORT_RUNS;
  SF.FleetDirector = FleetDirector;
})(window);
