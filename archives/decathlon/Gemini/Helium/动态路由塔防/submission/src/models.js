// Articulated 3D model builders for all 6 towers (+Lv2 & branches), 6 enemies, and 3 bosses!
// Friendly Towers: crisp pearl-titanium white / brushed ceramic / bright cyan-emerald-amber energy cores
// Enemies & Bosses: aggressive dark-obsidian / charcoal-iron / crimson-orange-magenta hostile forms
import * as THREE from 'three';

function matStd(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: opts.metal ?? 0.55,
    roughness: opts.rough ?? 0.35,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
  });
}

function enableShadow(obj) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = !child.userData.noShadow;
      child.receiveShadow = true;
    }
  });
  return obj;
}

// ---------- SHARED STATUS OVERLAYS ----------
export function createTowerOverlays() {
  const g = new THREE.Group();
  // Shield dome
  const shield = new THREE.Mesh(
    new THREE.SphereGeometry(0.86, 20, 14),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22, wireframe: false, depthWrite: false, side: THREE.DoubleSide })
  );
  shield.position.y = 0.85;
  shield.visible = false;
  shield.userData.noShadow = true;
  const shieldWire = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.9, 1),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc, wireframe: true, transparent: true, opacity: 0.45, depthWrite: false })
  );
  shieldWire.position.y = 0.85;
  shieldWire.visible = false;
  shieldWire.userData.noShadow = true;

  // Encrypt padlock cage
  const encGroup = new THREE.Group();
  encGroup.position.y = 1.65;
  const encShackle = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.055, 8, 18, Math.PI),
    matStd(0xf43f5e, { emissive: 0xe11d48, emissiveIntensity: 1.8, metal: 0.4, rough: 0.2 })
  );
  encShackle.position.y = 0.14;
  const encBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.42, 0.22),
    matStd(0x1f0a14, { emissive: 0xf43f5e, emissiveIntensity: 1.1, metal: 0.7, rough: 0.3 })
  );
  encGroup.add(encShackle, encBody);
  const encRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.76, 0.04, 8, 28),
    new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.85 })
  );
  encRing.rotation.x = Math.PI / 2;
  encRing.position.y = -0.8;
  encGroup.add(encRing);
  encGroup.visible = false;

  g.add(shield, shieldWire, encGroup);
  return { group: g, shield, shieldWire, encGroup };
}

// ---------- TOWER BUILDERS ----------
export function buildTowerModel(kind, level = 1, branch = null, onNode = false) {
  const root = new THREE.Group();
  const pearl = matStd(0xe8eff8, { metal: 0.25, rough: 0.28 });
  const armorWhite = matStd(0xd3dfed, { metal: 0.45, rough: 0.32 });
  const darkBase = matStd(0x2d3f54, { metal: 0.72, rough: 0.36 });
  const animParts = { turret: null, spinA: null, spinB: null, pulse: null, hover: null, coreMat: null };

  if (kind === 'firewall') {
    const cyan = matStd(0x38bdf8, { emissive: 0x0ea5e9, emissiveIntensity: 1.5, metal: 0.2, rough: 0.15 });
    const glass = matStd(0x0ea5e9, { emissive: 0x38bdf8, emissiveIntensity: 0.9, transparent: true, opacity: 0.58, metal: 0.1, rough: 0.1, side: THREE.DoubleSide });
    animParts.coreMat = cyan;

    const baseR = onNode ? 0.94 : 0.76;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(baseR * 0.92, baseR, 0.22, 8), darkBase);
    base.position.y = 0.11;
    root.add(base);

    // Armored bastion pillars
    const pillarPos = onNode
      ? [[-0.68, -0.68], [0.68, -0.68], [-0.68, 0.68], [0.68, 0.68]]
      : [[-0.62, 0], [0.62, 0]];
    for (const [px, pz] of pillarPos) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.28, level >= 2 ? 1.25 : 0.96, 0.28), pearl);
      p.position.set(px, level >= 2 ? 0.68 : 0.52, pz);
      root.add(p);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.32), cyan);
      cap.position.set(px, level >= 2 ? 1.32 : 1.02, pz);
      root.add(cap);
    }

    // Translucent energy barrier plates
    const barrierW = onNode ? 1.22 : 1.12;
    const barrierH = level >= 2 ? 0.98 : 0.74;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(barrierW, barrierH, 0.14), glass);
    wall.position.y = 0.22 + barrierH * 0.5;
    root.add(wall);
    if (onNode || level >= 2) {
      const wall2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, barrierH, barrierW), glass);
      wall2.position.y = 0.22 + barrierH * 0.5;
      root.add(wall2);
    }

    // Vertical shield ribs
    const ribs = level >= 2 ? [-0.36, 0, 0.36] : [-0.26, 0.26];
    for (const rx of ribs) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, barrierH + 0.16, 0.24), armorWhite);
      rib.position.set(rx, 0.22 + barrierH * 0.5, 0);
      root.add(rib);
    }

    // Overhead chevron arch on Lv2
    if (level >= 2) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.08, 8, 24, Math.PI), pearl);
      arch.position.y = 1.25;
      root.add(arch);
      const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), cyan);
      crest.position.y = 1.98;
      root.add(crest);
      animParts.spinA = crest;
    }

    const pulseRing = new THREE.Mesh(new THREE.TorusGeometry(onNode ? 0.88 : 0.62, 0.04, 8, 24), cyan);
    pulseRing.rotation.x = Math.PI / 2;
    pulseRing.position.y = 0.26;
    root.add(pulseRing);
    animParts.pulse = pulseRing;
  } else if (kind === 'honeypot') {
    const gold = matStd(0xfbbf24, { emissive: 0xf59e0b, emissiveIntensity: 1.5, metal: 0.3, rough: 0.18 });
    const copper = matStd(0xd97706, { metal: 0.72, rough: 0.28 });
    animParts.coreMat = gold;

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.7, 0.2, 6), darkBase);
    base.position.y = 0.1;
    root.add(base);

    // Sleek tripod struts
    for (let i = 0; i < 3; i++) {
      const ang = (i * Math.PI * 2) / 3;
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 0.16), pearl);
      strut.position.set(Math.cos(ang) * 0.38, 0.56, Math.sin(ang) * 0.38);
      strut.rotation.z = Math.cos(ang) * 0.35;
      strut.rotation.x = -Math.sin(ang) * 0.35;
      root.add(strut);
    }

    // Floating decoy crystal prism
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(branch === 'mirror' ? 0.34 : 0.28, 0), gold);
    core.position.y = 0.96;
    root.add(core);
    animParts.hover = core;
    animParts.spinA = core;

    // Protective ring cage
    const cage = new THREE.Group();
    cage.position.y = 0.96;
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.045, 8, 24), copper);
    r1.rotation.x = Math.PI * 0.35;
    cage.add(r1);
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.045, 8, 24), pearl);
    r2.rotation.y = Math.PI * 0.5;
    r2.rotation.x = -Math.PI * 0.25;
    cage.add(r2);
    root.add(cage);
    animParts.spinB = cage;

    if (branch === 'mirror') {
      // Twin reflective mirror discs
      const mirrorMat = matStd(0xfff3c4, { emissive: 0xfbbf24, emissiveIntensity: 0.75, metal: 0.9, rough: 0.1 });
      for (const side of [-1, 1]) {
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.07, 6), mirrorMat);
        disc.rotation.z = Math.PI / 2;
        disc.position.set(side * 0.62, 0, 0);
        cage.add(disc);
      }
      const crown = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.04, 8, 6), gold);
      crown.rotation.x = Math.PI / 2;
      crown.position.y = 1.48;
      root.add(crown);
    } else if (branch === 'trace') {
      // Tracking radar dishes & coral crosshair ring
      const coral = matStd(0xfb923c, { emissive: 0xea580c, emissiveIntensity: 1.6, metal: 0.2, rough: 0.2 });
      const dish = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.24, 12, 1, true), pearl);
      dish.position.y = 1.56;
      dish.rotation.x = Math.PI;
      root.add(dish);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), coral);
      eye.position.y = 1.66;
      root.add(eye);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.035, 8, 24), coral);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 1.58;
      root.add(ring);
      animParts.pulse = ring;
    }
  } else if (kind === 'airgap') {
    const emerald = matStd(0x10b981, { emissive: 0x059669, emissiveIntensity: 1.45, metal: 0.25, rough: 0.2 });
    const hazard = matStd(0xd97706, { metal: 0.55, rough: 0.42 });
    animParts.coreMat = emerald;

    // Octagonal bulkhead pedestal
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.98, 0.24, 8), darkBase);
    base.position.y = 0.12;
    root.add(base);

    // 4 heavy corner hydraulic stanchions
    const h = level >= 2 ? 1.46 : 1.16;
    for (const [sx, sz] of [[-0.66, -0.66], [0.66, -0.66], [-0.66, 0.66], [0.66, 0.66]]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.32, h, 0.32), level >= 2 ? pearl : armorWhite);
      col.position.set(sx, h * 0.5 + 0.16, sz);
      root.add(col);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.16, 0.35), hazard);
      stripe.position.set(sx, 0.38, sz);
      root.add(stripe);
    }

    // Twin interlocking armored blast shutter gates
    const gateThick = level >= 2 ? 0.32 : 0.22;
    const gateA = new THREE.Mesh(new THREE.BoxGeometry(1.18, h * 0.78, gateThick), pearl);
    gateA.position.y = h * 0.46 + 0.12;
    root.add(gateA);
    const gateB = new THREE.Mesh(new THREE.BoxGeometry(gateThick, h * 0.78, 1.18), armorWhite);
    gateB.position.y = h * 0.46 + 0.12;
    root.add(gateB);

    // Central emerald isolation seal lock
    const lock = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 8), emerald);
    lock.position.y = h + 0.24;
    root.add(lock);
    animParts.spinA = lock;

    if (level >= 2) {
      // Top armored vaulted crossbeam
      const beamA = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.2, 0.36), darkBase);
      beamA.position.y = h + 0.14;
      const beamB = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 1.62), darkBase);
      beamB.position.y = h + 0.14;
      root.add(beamA, beamB);
    }

    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.045, 8, 28), emerald);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.28;
    root.add(halo);
    animParts.pulse = halo;
  } else if (kind === 'interceptor') {
    const accentColor = branch === 'pierce' ? 0x38bdf8 : (branch === 'suppress' ? 0x67e8f9 : 0x60a5fa);
    const accent = matStd(accentColor, { emissive: branch === 'pierce' ? 0x0284c7 : (branch === 'suppress' ? 0x06b6d4 : 0x2563eb), emissiveIntensity: 1.5, metal: 0.25, rough: 0.16 });
    animParts.coreMat = accent;

    // Circular precision gimbal base
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.78, 0.28, 16), darkBase);
    base.position.y = 0.14;
    root.add(base);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.56, 0.44, 12), armorWhite);
    collar.position.y = 0.48;
    root.add(collar);
    // Direction indicator arrow painted on pedestal edge
    const turret = new THREE.Group();
    turret.position.y = 0.88;

    // Main turret body (faces +Z!)
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.42, 0.84), pearl);
    turret.add(body);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.16), accent);
    visor.position.set(0, 0.1, 0.38);
    turret.add(visor);

    if (branch === 'pierce') {
      // Long sleek split twin-rail accelerator lance
      for (const side of [-0.14, 0.14]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 1.82), pearl);
        rail.position.set(side, 0.02, 1.02);
        turret.add(rail);
      }
      const coreRail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 1.72), accent);
      coreRail.position.set(0, 0.02, 1.00);
      turret.add(coreRail);
      for (const zOff of [0.68, 1.08, 1.48]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 8, 16), accent);
        ring.position.set(0, 0.02, zOff);
        turret.add(ring);
      }
      // Stabilizer wings
      for (const s of [-1, 1]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.62), darkBase);
        fin.position.set(s * 0.48, 0.05, -0.05);
        fin.rotation.z = s * 0.25;
        turret.add(fin);
      }
    } else if (branch === 'suppress') {
      // Wide triple-barrel cryo rotary repeater (true Z-axis spinning cluster!)
      const rotor = new THREE.Group();
      rotor.position.set(0, 0.02, 0.62);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.72, 12), darkBase);
      drum.rotation.x = Math.PI / 2;
      rotor.add(drum);
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.88, 8), pearl);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0.16);
        rotor.add(barrel);
      }
      turret.add(rotor);
      animParts.spinA = rotor;
      const cryoboxL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.46), accent);
      cryoboxL.position.set(-0.46, 0.06, 0.1);
      const cryoboxR = cryoboxL.clone();
      cryoboxR.position.x = 0.46;
      turret.add(cryoboxL, cryoboxR);
    } else {
      // Lv1 standard clean railgun turret
      const barrelL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.92), darkBase);
      barrelL.position.set(-0.14, 0.0, 0.68);
      const barrelR = barrelL.clone();
      barrelR.position.x = 0.14;
      const coil = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.78), accent);
      coil.position.set(0, 0.0, 0.66);
      turret.add(barrelL, barrelR, coil);
    }

    root.add(turret);
    animParts.turret = turret;
  } else if (kind === 'sandbox') {
    const violet = matStd(0xa78bfa, { emissive: 0x7c3aed, emissiveIntensity: 1.55, metal: 0.2, rough: 0.12 });
    animParts.coreMat = violet;

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.82, 0.26, 6), darkBase);
    base.position.y = 0.13;
    root.add(base);

    // Angled ceramic containment emitter prongs
    const prongCount = level >= 2 ? 6 : 3;
    for (let i = 0; i < prongCount; i++) {
      const a = (i * Math.PI * 2) / prongCount;
      const prong = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.92, 0.18), pearl);
      prong.position.set(Math.cos(a) * 0.52, 0.62, Math.sin(a) * 0.52);
      prong.rotation.z = Math.cos(a) * 0.28;
      prong.rotation.x = -Math.sin(a) * 0.28;
      root.add(prong);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.2), violet);
      tip.position.set(Math.cos(a) * 0.42, 1.06, Math.sin(a) * 0.42);
      root.add(tip);
    }

    // Floating crystalline prism scanner
    const prism = new THREE.Mesh(new THREE.OctahedronGeometry(level >= 2 ? 0.36 : 0.3, 0), violet);
    prism.position.y = 1.08;
    root.add(prism);
    animParts.hover = prism;
    animParts.spinA = prism;

    const scanRing = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.04, 8, 28), violet);
    scanRing.rotation.x = Math.PI / 2;
    scanRing.position.y = 1.06;
    root.add(scanRing);
    animParts.pulse = scanRing;

    // Subtle rotating radar sweep fan on Sandbox base for unmistakable detector identity!
    const sweepMat = new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });
    const sweepFan = new THREE.Mesh(new THREE.CircleGeometry(1.45, 16, 0, Math.PI * 0.42), sweepMat);
    sweepFan.rotation.x = -Math.PI / 2;
    sweepFan.position.y = 0.08;
    sweepFan.userData.noShadow = true;
    root.add(sweepFan);
    animParts.sweep = sweepFan;

    if (level >= 2) {
      const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.042, 8, 28), pearl);
      outerRing.position.y = 1.08;
      outerRing.rotation.x = 0.7;
      root.add(outerRing);
      animParts.spinB = outerRing;
    }
  } else if (kind === 'repair') {
    const mint = matStd(0x34d399, { emissive: 0x10b981, emissiveIntensity: 1.5, metal: 0.2, rough: 0.15 });
    animParts.coreMat = mint;

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.78, 0.24, 12), darkBase);
    base.position.y = 0.12;
    root.add(base);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.44, 0.78, 8), pearl);
    spire.position.y = 0.58;
    root.add(spire);

    // Floating 3D Medical Plus Cross raised clearly above halo arms!
    const cross = new THREE.Group();
    cross.position.y = 1.42;
    const barA = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.19, 0.17), mint);
    const barB = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.58, 0.17), mint);
    cross.add(barA, barB);
    root.add(cross);
    animParts.hover = cross;
    animParts.spinA = cross;

    // Curved halo support arms
    const arms = new THREE.Group();
    arms.position.y = 0.92;
    for (let i = 0; i < (level >= 2 ? 4 : 2); i++) {
      const a = (i * Math.PI * 2) / (level >= 2 ? 4 : 2);
      const arm = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.045, 8, 16, Math.PI * 0.7), armorWhite);
      arm.rotation.y = a;
      arm.rotation.z = -0.35;
      arms.add(arm);
    }
    root.add(arms);
    animParts.spinB = arms;

    if (level >= 2) {
      const drone = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), mint);
      drone.position.set(0.68, 0.42, 0);
      arms.add(drone);
    }
  }

  // Upgrade star/chevron band on Lv2
  if (level >= 2) {
    const lvRing = new THREE.Mesh(
      new THREE.TorusGeometry(onNode ? 0.96 : 0.76, 0.032, 6, 24),
      matStd(0xfde68a, { emissive: 0xf59e0b, emissiveIntensity: 1.2 })
    );
    lvRing.rotation.x = Math.PI / 2;
    lvRing.position.y = 0.12;
    root.add(lvRing);
  }

  enableShadow(root);
  root.userData.animParts = animParts;
  root.userData.overlays = createTowerOverlays();
  root.add(root.userData.overlays.group);
  return root;
}

// ---------- ENEMY & BOSS BUILDERS ----------
export function buildEnemyModel(type) {
  const root = new THREE.Group();
  const obsidian = matStd(0x1f1926, { metal: 0.68, rough: 0.36 });
  const iron = matStd(0x3a2d32, { metal: 0.78, rough: 0.38 });
  const animParts = { segments: [], wings: [], pods: [], disguisedMesh: null, revealedGroup: null, cloakMats: [], coreMat: null, ringA: null, ringB: null, dropRing: null };

  if (type === 'worm') {
    const red = matStd(0xef4444, { emissive: 0xdc2626, emissiveIntensity: 1.5, metal: 0.3, rough: 0.25 });
    animParts.coreMat = red;
    // 5 articulated segments (head faces +Z)
    for (let i = 0; i < 5; i++) {
      const seg = new THREE.Group();
      const s = 1 - i * 0.12;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.42 * s, 0.28 * s, 0.34 * s), i === 0 ? obsidian : iron);
      body.position.y = 0.26;
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.18 * s, 0.12 * s, 0.16 * s), red);
      ridge.position.y = 0.42;
      seg.add(body, ridge);
      if (i === 0) {
        // Snapping front mandibles
        for (const side of [-1, 1]) {
          const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 4), red);
          jaw.rotation.x = Math.PI / 2;
          jaw.rotation.z = side * -0.35;
          jaw.position.set(side * 0.16, 0.25, 0.26);
          seg.add(jaw);
        }
      }
      seg.position.z = 0.36 - i * 0.26;
      root.add(seg);
      animParts.segments.push(seg);
    }
  } else if (type === 'flooder') {
    const orange = matStd(0xf97316, { emissive: 0xea580c, emissiveIntensity: 1.65, metal: 0.35, rough: 0.22 });
    animParts.coreMat = orange;
    // Brutalist molten DDoS cluster
    const core = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), iron);
    core.position.y = 0.56;
    root.add(core);
    const furnace = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.44, 0.72), orange);
    furnace.position.set(0, 0.54, 0.12);
    root.add(furnace);
    // Front battering ram bumper
    const ram = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.36, 0.22), obsidian);
    ram.position.set(0, 0.46, 0.48);
    root.add(ram);

    for (let i = 0; i < 6; i++) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.26), i % 2 === 0 ? obsidian : orange);
      const a = (i * Math.PI * 2) / 6;
      pod.position.set(Math.cos(a) * 0.52, 0.62 + (i % 2) * 0.22, Math.sin(a) * 0.48);
      root.add(pod);
      animParts.pods.push({ mesh: pod, baseAngle: a, radius: 0.54, baseY: 0.62 + (i % 2) * 0.18 });
    }
  } else if (type === 'trojan') {
    // Disguised state: benign-looking translucent cyan-white packet cube!
    const benign = new THREE.Group();
    const packet = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.54, 0.54),
      matStd(0xe0f2fe, { emissive: 0x38bdf8, emissiveIntensity: 0.75, transparent: true, opacity: 0.85, metal: 0.2, rough: 0.2 })
    );
    packet.position.y = 0.52;
    const wire = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.6, 0.6),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, wireframe: true })
    );
    wire.position.y = 0.52;
    // Tiny suspicious amber micro-seam inside
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), matStd(0xd946ef, { emissive: 0xc026d3, emissiveIntensity: 1.5 }));
    seam.position.y = 0.52;
    benign.add(packet, wire, seam);
    root.add(benign);
    animParts.disguisedMesh = benign;

    // Revealed state: sinister horned arachnid magenta core!
    const rev = new THREE.Group();
    const magenta = matStd(0xd946ef, { emissive: 0xc026d3, emissiveIntensity: 1.8, metal: 0.3, rough: 0.2 });
    animParts.coreMat = magenta;
    const skull = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), obsidian);
    skull.position.y = 0.58;
    rev.add(skull);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), magenta);
    eye.position.set(0, 0.6, 0.28);
    rev.add(eye);
    for (let i = 0; i < 4; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const zOff = i < 2 ? 0.22 : -0.22;
      const leg = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.58, 4), magenta);
      leg.position.set(side * 0.44, 0.34, zOff);
      leg.rotation.z = side * 0.62;
      rev.add(leg);
      animParts.segments.push(leg);
    }
    // Split shell plates flanking it
    for (const s of [-1, 1]) {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.46, 0.46), matStd(0x93c5fd, { transparent: true, opacity: 0.55 }));
      sh.position.set(s * 0.52, 0.66, 0);
      sh.rotation.z = s * -0.45;
      rev.add(sh);
    }
    rev.visible = false;
    root.add(rev);
    animParts.revealedGroup = rev;
  } else if (type === 'ransomware') {
    const crimson = matStd(0xe11d48, { emissive: 0xf43f5e, emissiveIntensity: 1.65, metal: 0.3, rough: 0.2 });
    const brass = matStd(0xb45309, { metal: 0.8, rough: 0.3 });
    animParts.coreMat = crimson;

    // Floating angular obsidian monolith
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.15, 6), obsidian);
    body.position.y = 0.86;
    body.rotation.x = Math.PI;
    root.add(body);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.32, 0.24, 6), brass);
    collar.position.y = 1.02;
    root.add(collar);

    // Overhead spinning padlock halo
    const lock = new THREE.Group();
    lock.position.y = 1.56;
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 16, Math.PI), crimson);
    shackle.position.y = 0.12;
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.32, 0.16), crimson);
    lock.add(shackle, pad);
    root.add(lock);
    animParts.ringA = lock;

    // Twin emitter claws
    for (const s of [-1, 1]) {
      const claw = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 0.18), crimson);
      claw.position.set(s * 0.52, 0.94, 0.2);
      claw.rotation.x = 0.35;
      root.add(claw);
      animParts.segments.push(claw);
    }
  } else if (type === 'rogueap') {
    const pink = matStd(0xec4899, { emissive: 0xdb2777, emissiveIntensity: 1.8, metal: 0.25, rough: 0.2 });
    animParts.coreMat = pink;

    // Hovering pod (parent mesh y placed at FLY_HEIGHT!)
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.28, 6), obsidian);
    root.add(pod);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), pink);
    bulb.position.y = 0.22;
    root.add(bulb);
    // Spinning antenna arms
    const rotor = new THREE.Group();
    rotor.position.y = 0.1;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI * 2) / 4;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 0.1), iron);
      arm.rotation.y = a;
      rotor.add(arm);
      const ant = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.36, 4), pink);
      ant.position.set(Math.cos(a) * 0.42, 0.18, Math.sin(a) * 0.42);
      rotor.add(ant);
    }
    root.add(rotor);
    animParts.ringA = rotor;

    // Downward pulsing wireless wave arcs + soft signal scan cone
    const wave = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.035, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.75 })
    );
    wave.rotation.x = Math.PI / 2;
    wave.position.y = -0.35;
    const scanCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.62, 1.55, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xec4899, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })
    );
    scanCone.position.y = -0.82;
    scanCone.userData.noShadow = true;
    root.add(wave, scanCone);
    animParts.ringB = wave;
  } else if (type === 'packer') {
    const violet = matStd(0x8b5cf6, { emissive: 0x7c3aed, emissiveIntensity: 1.55, metal: 0.3, rough: 0.22 });
    const brass = matStd(0xca8a04, { metal: 0.75, rough: 0.32 });
    animParts.coreMat = violet;

    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.78, 6), obsidian);
    core.position.y = 0.54;
    root.add(core);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), violet);
    dome.position.y = 0.96;
    root.add(dome);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.055, 8, 6), brass);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.56;
    root.add(band);

    // 4 orbiting hexagonal armor shield plates
    for (let i = 0; i < 4; i++) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.09), violet);
      const a = (i * Math.PI * 2) / 4;
      plate.position.set(Math.cos(a) * 0.72, 0.62, Math.sin(a) * 0.72);
      plate.rotation.y = -a + Math.PI / 2;
      root.add(plate);
      animParts.pods.push({ mesh: plate, baseAngle: a, radius: 0.72, baseY: 0.62, faceOut: true });
    }
  } else if (type === 'wankui') {
    // BOSS 1: 万傀 — Botnet Hive Dreadnought
    const orange = matStd(0xf97316, { emissive: 0xea580c, emissiveIntensity: 1.85, metal: 0.35, rough: 0.2 });
    animParts.coreMat = orange;
    const hull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), obsidian);
    hull.position.y = 1.25;
    root.add(hull);
    const furnace = new THREE.Mesh(new THREE.SphereGeometry(0.58, 16, 14), orange);
    furnace.position.set(0, 1.22, 0.42);
    root.add(furnace);
    const crown = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.11, 8, 6), iron);
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 1.56;
    root.add(crown);
    animParts.ringA = crown;
    // 4 articulated hydraulic spider-legs
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI * 2) / 4 + Math.PI * 0.25;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.32, 0.28), iron);
      leg.position.set(Math.cos(a) * 0.96, 0.62, Math.sin(a) * 0.96);
      leg.rotation.z = Math.cos(a) * 0.42;
      leg.rotation.x = -Math.sin(a) * 0.42;
      root.add(leg);
      animParts.segments.push(leg);
    }
    // 6 orbiting zombie botnet drone pods
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      const pod = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), orange);
      pod.position.set(Math.cos(a) * 1.48, 1.65, Math.sin(a) * 1.48);
      root.add(pod);
      animParts.pods.push({ mesh: pod, baseAngle: a, radius: 1.48, baseY: 1.65 });
    }
  } else if (type === 'mirage') {
    // BOSS 2: 蜃楼 — Mirror Prism Deceiver
    const purple = matStd(0xa855f7, { emissive: 0x9333ea, emissiveIntensity: 1.9, metal: 0.45, rough: 0.12 });
    const mirror = matStd(0xddd6fe, { emissive: 0x7c3aed, emissiveIntensity: 0.9, metal: 0.95, rough: 0.08 });
    animParts.coreMat = purple;
    const eye = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), purple);
    eye.position.y = 1.68;
    root.add(eye);
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.085, 8, 6), mirror);
    ring1.position.y = 1.68;
    root.add(ring1);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.075, 8, 8), purple);
    ring2.position.y = 1.68;
    ring2.rotation.x = 0.85;
    root.add(ring2);
    animParts.ringA = ring1;
    animParts.ringB = ring2;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.92, 4), mirror);
      shard.position.set(Math.cos(a) * 1.25, 1.55, Math.sin(a) * 1.25);
      root.add(shard);
      animParts.pods.push({ mesh: shard, baseAngle: a, radius: 1.25, baseY: 1.55 });
    }
  } else if (type === 'zheying') {
    // BOSS 3: 蛰影 — Obsidian Stealth-Seraph Apex Threat
    const crimson = matStd(0xf43f5e, { emissive: 0xe11d48, emissiveIntensity: 2.0, metal: 0.35, rough: 0.18, transparent: true, opacity: 1 });
    const cloakHull = matStd(0x160d18, { metal: 0.82, rough: 0.22, transparent: true, opacity: 1 });
    animParts.coreMat = crimson;
    animParts.cloakMats.push(crimson, cloakHull);

    const torso = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.9, 6), cloakHull);
    torso.position.y = 1.55;
    torso.rotation.x = Math.PI;
    root.add(torso);
    const heart = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), crimson);
    heart.position.set(0, 1.68, 0.28);
    root.add(heart);

    // 6 articulated swept blade-wings!
    for (let i = 0; i < 3; i++) {
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(1.45 - i * 0.2, 0.14, 0.36), i === 0 ? crimson : cloakHull);
        wing.position.set(side * (0.98 - i * 0.1), 1.95 - i * 0.38, -0.22);
        wing.rotation.z = side * (0.45 - i * 0.22);
        wing.rotation.y = side * -0.25;
        root.add(wing);
        animParts.wings.push({ mesh: wing, side, idx: i });
      }
    }

    // Triple dorsal halo rings seated cleanly behind blade-wings
    const haloA = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.048, 8, 32), crimson);
    haloA.position.set(0, 2.02, -0.52);
    root.add(haloA);
    const haloB = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.042, 8, 6), cloakHull);
    haloB.position.set(0, 2.02, -0.56);
    root.add(haloB);
    animParts.ringA = haloA;
    animParts.ringB = haloB;
  }

  // Ground shield ring for Packer-shielded enemies
  const isBossModel = type === 'wankui' || type === 'mirage' || type === 'zheying';
  const shieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(isBossModel ? 1.55 : 0.72, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })
  );
  shieldBubble.position.y = type === 'rogueap' ? 0 : (isBossModel ? 1.45 : 0.65);
  shieldBubble.visible = false;
  shieldBubble.userData.noShadow = true;
  root.add(shieldBubble);
  animParts.shieldBubble = shieldBubble;

  // Snare lock ring
  const snareRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.66, 0.055, 6, 18),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
  );
  snareRing.rotation.x = Math.PI / 2;
  snareRing.position.y = 0.25;
  snareRing.visible = false;
  snareRing.userData.noShadow = true;
  root.add(snareRing);
  animParts.snareRing = snareRing;

  // Vuln crosshair mark
  const vulnRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.54, 0.04, 6, 4),
    new THREE.MeshBasicMaterial({ color: 0xfb923c })
  );
  vulnRing.rotation.x = Math.PI / 2;
  vulnRing.position.y = 1.2;
  vulnRing.visible = false;
  vulnRing.userData.noShadow = true;
  root.add(vulnRing);
  animParts.vulnRing = vulnRing;

  // Slow / suppression ring (amber on legacy/downgraded links, ice-cyan under interceptor suppression)
  const slowR = isBossModel ? 1.32 : (type === 'flooder' || type === 'packer' ? 0.78 : 0.54);
  const slowRing = new THREE.Mesh(
    new THREE.TorusGeometry(slowR, 0.04, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.9 })
  );
  slowRing.rotation.x = Math.PI / 2;
  slowRing.position.y = type === 'rogueap' ? -0.18 : 0.22;
  slowRing.visible = false;
  slowRing.userData.noShadow = true;
  root.add(slowRing);
  animParts.slowRing = slowRing;

  enableShadow(root);
  root.userData.animParts = animParts;
  return root;
}

export function buildIsolatorModel() {
  const root = new THREE.Group();
  const amber = matStd(0xf59e0b, { emissive: 0xd97706, emissiveIntensity: 1.5, metal: 0.35, rough: 0.22 });
  const steel = matStd(0x334155, { metal: 0.78, rough: 0.34 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.92, 0.22, 6), steel);
  base.position.y = 0.11;
  root.add(base);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.95, 0.24), amber);
    pylon.position.set(Math.cos(a) * 0.56, 0.58, Math.sin(a) * 0.56);
    root.add(pylon);
  }
  const barrier = new THREE.Mesh(
    new THREE.CylinderGeometry(0.76, 0.76, 0.85, 6, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false })
  );
  barrier.position.y = 0.56;
  root.add(barrier);
  const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), amber);
  beacon.position.y = 1.28;
  root.add(beacon);
  enableShadow(root);
  root.userData.beacon = beacon;
  return root;
}
