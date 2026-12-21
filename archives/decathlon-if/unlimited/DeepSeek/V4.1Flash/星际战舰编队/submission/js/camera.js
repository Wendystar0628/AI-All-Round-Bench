// Cinematic camera program. A single global clock drives all shots.
const CAM = (() => {
  const OPEN_POS = [
    [0, -520, 140, -900],
    [3, -1100, 350, -700],
    [6, -2000, 800, 900],
    [9, -1600, 650, 600],
    [12, -900, 260, 280],
    [15, -600, 90, 205],
    [17.5, -460, 30, 176],
  ];
  const OPEN_TGT = [
    [0, -120, 120, -450],
    [3, 0, 100, -300],
    [6, 0, 100, -200],
    [9, 0, 80, 100],
    [12, -150, 60, 180],
    [15, -300, 30, 195],
    [17.5, -300, 25, 192],
  ];
  const OPEN_FOV = [[0, 50], [3, 53], [6, 62], [9, 58], [12, 54], [15, 56], [17.5, 58]];

  const closingPos = [
    [0, -230, 760, 380],
    [4, -900, 900, -300],
    [7, -1750, 950, -1300],
    [10, -2500, 720, -2750],
  ];
  const closingTgt = [
    [0, 0, 60, 400],
    [4, 0, 80, 200],
    [7, 0, 100, -100],
    [10, 0, 120, -100],
  ];

  const shots = [
    { t0: 0, t1: 17.5, scene: 'exterior', pos: OPEN_POS, tgt: OPEN_TGT, fov: OPEN_FOV, roll: [[0, 0]] },
    {
      // Through the hangar mouth, drifting between the docked rows with a shuttle
      // running ahead toward the far gate.
      t0: 17.5, t1: 24.5, scene: 'hangar',
      pos: [[0, -178, 40, -24], [1.4, -162, 37, -16], [3.2, -128, 34, 2], [4.8, -64, 32, 14], [6.2, 10, 31, -4], [7, 100, 28, 18]],
      tgt: [[0, 70, 22, 4], [1.4, 100, 21, 0], [3.2, 130, 20, -4], [4.8, 168, 17, 0], [6.2, 184, 15, 2], [7, 188, 14, 4]],
      fov: [[0, 70], [2.2, 66], [4.6, 61], [7, 54]], roll: [[0, 0.008], [4, -0.012], [7, 0.01]],
    },
    {
      // Weapon-loading gallery: weaving between the tall loading machines while the
      // big cross-frames sweep past overhead.
      t0: 24.5, t1: 31.5, scene: 'corridor',
      pos: [[0, -186, 34, -4], [1.8, -140, 30, 5], [3.6, -78, 38, 3], [5.2, -6, 44, -4], [6.6, 86, 36, 5], [7, 152, 30, 1]],
      tgt: [[0, 0, 30, 0], [1.8, 60, 32, 0], [3.6, 120, 36, 2], [5.2, 170, 34, 0], [6.6, 192, 32, 0], [7, 194, 30, 0]],
      fov: [[0, 66], [3.6, 61], [7, 55]], roll: [[0, 0.012], [3.5, -0.01], [7, 0.006]],
    },
    {
      // Vertical ascent through the power-core atrium: the core, its five tiers and
      // the wall buttresses are exposed as the camera rises through the open sector.
      t0: 31.5, t1: 39.5, scene: 'core',
      pos: [[0, 58, 34, 92], [1.8, 52, 60, 96], [3.6, 36, 100, 96], [5.6, 6, 148, 94], [7.2, -30, 196, 82]],
      tgt: [[0, 0, 70, 0], [1.8, 0, 100, 0], [3.6, 0, 132, 0], [5.6, 0, 140, 0], [7.2, 0, 95, 0]],
      fov: [[0, 72], [3.6, 76], [7.2, 80]], roll: [[0, 0.015], [4, -0.012], [7.2, 0.02]],
    },
    {
      // The bridge: a high side aisle, drifting toward the central holo and the
      // panoramic window as the formation light comes through the glass.
      t0: 39.5, t1: 46.5, scene: 'bridge',
      pos: [[0, -38, 31, 52], [1.6, -28, 35, 42], [3.4, -14, 38, 28], [5.2, 6, 42, 16], [7, 16, 34, 8]],
      tgt: [[0, 0, 26, -34], [1.6, 0, 24, -48], [3.4, 0, 22, -60], [5.2, 0, 20, -66], [7, 0, 28, -50]],
      fov: [[0, 68], [3.4, 65], [7, 62]], roll: [[0, 0]],
    },
    {
      // Main gun: from the muzzle and the forked prow, pulling out to put the
      // beam, the flagship and its target asteroid in one frame.
      t0: 46.5, t1: 50.4, scene: 'exterior',
      pos: [[0, 650, 250, -880], [1.2, 900, 320, -900], [2.5, 1250, 430, -980], [3.9, 1600, 520, -1050]],
      tgt: [[0, 0, 30, -700], [1.2, 0, 50, -850], [2.5, -80, 90, -1150], [3.9, -150, 110, -1300]],
      fov: [[0, 58], [2, 60], [3.9, 62]], roll: [[0, 0.01], [3.9, -0.02]],
    },
    {
      // Close on the main target while the beam is still boring in; the body
      // splits into large blocks under the light.
      t0: 50.4, t1: 53.2, scene: 'exterior',
      pos: [[0, 600, 420, -1350], [1.3, 700, 455, -1300], [2.8, 900, 540, -1150]],
      tgt: [[0, -300, 180, -2050], [1.3, -300, 180, -2000], [2.8, -150, 160, -1850]],
      fov: [[0, 55], [2.8, 60]], roll: [[0, -0.015], [2.8, 0.02]],
    },
    {
      // Pulse batteries: the broadside batteries drum out grouped volleys while
      // the second asteroid takes repeated hits.
      t0: 53.2, t1: 56.4, scene: 'exterior',
      pos: [[0, 1300, 820, 250], [1.4, 1220, 800, 180], [3.2, 1100, 760, 80]],
      tgt: [[0, 400, -60, -1750], [1.4, 380, -70, -1800], [3.2, 350, -80, -1850]],
      fov: [[0, 65], [3.2, 62]], roll: [[0, 0.01], [3.2, -0.015]],
    },
    {
      // Escort point-defence: the little asteroid, the stitching tracer fire and
      // the escorts that own it.
      t0: 56.4, t1: 59.4, scene: 'exterior',
      pos: [[0, 950, 900, -450], [1.4, 860, 820, -520], [3, 780, 760, -600]],
      tgt: [[0, 250, -130, -1550], [1.4, 230, -160, -1600], [3, 210, -190, -1650]],
      fov: [[0, 55], [3, 58]], roll: [[0, -0.012], [3, 0.018]],
    },
    {
      // Missile vanguard: long arcs from the launch racks onto the far cluster,
      // followed by a delayed heavy break-up.
      t0: 59.4, t1: 62.8, scene: 'exterior',
      pos: [[0, 2100, 760, -1150], [1.7, 1980, 620, -1350], [3.4, 1860, 520, -1600]],
      tgt: [[0, 800, 220, -2000], [1.7, 950, 280, -2300], [3.4, 1050, 320, -2520]],
      fov: [[0, 58], [3.4, 54]], roll: [[0, 0.01], [3.4, -0.012]],
    },
    {
      // Shields unfold across the whole formation; the camera drifts back to hold
      // the array together before the acceleration.
      t0: 62.8, t1: 70.0, scene: 'exterior',
      pos: [[0, 2300, 1320, 1780], [3.6, 2050, 1120, 1250], [7.2, 1700, 900, 720]],
      tgt: [[0, 0, 190, 0], [3.6, 0, 140, 220], [7.2, 0, 105, 380]],
      fov: [[0, 50], [7.2, 54]], roll: [[0, -0.015], [4, 0.012], [7.2, -0.006]],
    },
    {
      t0: 70, t1: 80, scene: 'exterior',
      pos: [[0, 300, 600, -1600], [3, 60, 380, -1050], [6, -180, 240, -800], [8, -340, 120, -700], [10, -520, 140, -900]],
      tgt: [[0, 0, 100, -400], [3, -20, 100, -450], [6, -80, 110, -450], [8, -100, 115, -450], [10, -120, 120, -450]],
      fov: [[0, 56], [6, 52], [10, 50]], roll: [[0, 0]],
    },
  ];

  const fallback = { pos: [-760, 160, 280], tgt: [0, 55, -60], fov: 52 };

  function build(pos, target, fov, roll, time) {
    const aspect = (typeof window !== 'undefined' && window.__ASPECT) || 16 / 9;
    const view = M.mat4LookAt(pos, target, [Math.sin(roll), Math.cos(roll), 0]);
    const proj = M.mat4Perspective(fov * Math.PI / 180, aspect, 2.5, 90000);
    const viewProj = M.mat4Multiply(proj, view);
    return {
      pos, target, fov, roll, time,
      view, proj, viewProj,
      invVP: M.mat4Invert(viewProj),
      aspect,
    };
  }

  function sample(t) {
    t = ((t % 80) + 80) % 80;
    let shot = null;
    for (const s of shots) if (t >= s.t0 && t < s.t1) { shot = s; break; }
    if (!shot) {
      const cam = build(fallback.pos, fallback.tgt, fallback.fov, 0, t);
      cam.scene = 'exterior';
      return cam;
    }
    const lt = t - shot.t0;
    const pos = M.sampleKeys(shot.pos, lt);
    const tgt = M.sampleKeys(shot.tgt, lt);
    const fov = M.sampleScalarKeys(shot.fov, lt);
    const roll = shot.roll ? M.sampleScalarKeys(shot.roll, lt) : 0;
    const cam = build(pos, tgt, fov, roll, t);
    cam.scene = shot.scene;
    cam.shot = shot;
    return cam;
  }

  return { sample, build, shots, OPEN_POS, OPEN_TGT };
})();
