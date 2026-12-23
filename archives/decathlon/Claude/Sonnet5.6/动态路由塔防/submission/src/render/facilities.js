// Impassable data facilities, themed per network.
import * as THREE from 'three';

export function facility(themeName, b, info, fans) {
  const v = info.rng.int(0, 2);
  if (themeName === 'enterprise') [serverRacks, storageArray, workstations][v](b, info, fans);
  else if (themeName === 'backbone') [coolingUnit, fibreFrame, antennaMast][v](b, info, fans);
  else [pressureTank, plcCabinets, gearbox][v](b, info, fans);
}

export function serverRacks(b, { p, rng, theme }) {
  const h = rng.range(1.0, 1.45);
  for (const dx of [-0.42, 0.42]) {
    b.rbox(0.68, h, 1.34, 0.04, { pos: [p.x + dx, h / 2, p.z], color: theme.facility, metal: 0.75, rough: 0.35 });
    b.rbox(0.72, 0.06, 1.38, 0.02, { pos: [p.x + dx, h + 0.03, p.z], color: theme.facility2, metal: 0.85, rough: 0.3 });
    // blade fronts with activity LEDs
    for (let k = 0; k < Math.floor(h / 0.14) - 1; k++) {
      const y = 0.14 + k * 0.14;
      b.box(0.56, 0.1, 0.02, { pos: [p.x + dx, y, p.z + 0.675], color: 0x0a1122, metal: 0.5, rough: 0.6 });
      for (let j = 0; j < 4; j++) {
        if (rng.next() < 0.6) b.box(0.028, 0.025, 0.012, { pos: [p.x + dx - 0.2 + j * 0.075, y, p.z + 0.69], color: rng.next() < 0.12 ? 0xffb03a : theme.led, em: 1.6 });
      }
      b.box(0.18, 0.012, 0.012, { pos: [p.x + dx + 0.14, y, p.z + 0.69], color: theme.facility2, metal: 0.9, rough: 0.3 });
    }
    b.box(0.02, h * 0.8, 0.04, { pos: [p.x + dx + (dx > 0 ? 0.35 : -0.35), h * 0.5, p.z - 0.3], color: theme.accent, em: 0.9 });
  }
  b.box(1.6, 0.05, 0.18, { pos: [p.x, h + 0.16, p.z - 0.45], color: theme.facility2, metal: 0.9, rough: 0.4 });
  b.tube([[p.x - 0.5, h + 0.2, p.z - 0.45], [p.x, h + 0.34, p.z - 0.45], [p.x + 0.5, h + 0.2, p.z - 0.45]], 0.035, { color: 0x2f6bff, rough: 0.6 });
}

export function storageArray(b, { p, theme, rng }) {
  for (const [dx, dz] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) {
    const h = rng.range(0.7, 1.2);
    b.cyl(0.33, 0.36, h, 16, { pos: [p.x + dx, h / 2, p.z + dz], color: theme.facility2, metal: 0.85, rough: 0.28 });
    for (let k = 1; k < 4; k++) b.torus(0.342, 0.012, { pos: [p.x + dx, (h * k) / 4, p.z + dz], rot: [Math.PI / 2, 0, 0], color: theme.accent, em: k === 3 ? 1.2 : 0.35, rs: 24 });
    b.cyl(0.24, 0.3, 0.09, 16, { pos: [p.x + dx, h + 0.045, p.z + dz], color: theme.facility, metal: 0.9, rough: 0.3 });
    b.cyl(0.08, 0.08, 0.02, 10, { pos: [p.x + dx, h + 0.1, p.z + dz], color: theme.led, em: 1.5 });
  }
}

export function workstations(b, { p, theme, rng }) {
  b.box(1.6, 0.04, 1.6, { pos: [p.x, 0.02, p.z], color: 0x25324f, rough: 0.8 });
  for (const [dx, dz, ry] of [[-0.36, -0.36, 0], [0.36, 0.36, Math.PI]]) {
    b.group({ pos: [p.x + dx, 0, p.z + dz], rot: [0, ry, 0] }, () => {
      b.box(0.72, 0.05, 0.42, { pos: [0, 0.42, 0], color: 0x8b9cc0, metal: 0.4, rough: 0.4 });
      for (const lx of [-0.32, 0.32]) b.box(0.04, 0.4, 0.36, { pos: [lx, 0.2, 0], color: theme.facility, metal: 0.8, rough: 0.4 });
      b.rbox(0.48, 0.32, 0.04, 0.015, { pos: [0, 0.68, -0.1], color: 0x0d1428, metal: 0.6, rough: 0.3 });
      b.box(0.43, 0.27, 0.01, { pos: [0, 0.68, -0.076], color: rng.next() < 0.5 ? 0x4fb8ff : theme.warm, em: 0.85 });
      b.box(0.04, 0.1, 0.04, { pos: [0, 0.49, -0.1], color: theme.facility });
      b.box(0.3, 0.02, 0.12, { pos: [0, 0.455, 0.09], color: 0x1b2540 });
      b.cyl(0.14, 0.12, 0.08, 12, { pos: [0.05, 0.24, 0.4], color: 0x39508a, rough: 0.7 });
      b.rbox(0.24, 0.3, 0.05, 0.02, { pos: [0.05, 0.42, 0.52], color: 0x39508a, rough: 0.7 });
    });
  }
  // potted beacon
  b.cyl(0.12, 0.09, 0.2, 10, { pos: [p.x + 0.55, 0.12, p.z - 0.55], color: theme.facility2, metal: 0.7 });
  b.ico(0.17, 0, { pos: [p.x + 0.55, 0.36, p.z - 0.55], color: 0x2fbf8f, em: 0.25, rough: 0.7 });
}

export function coolingUnit(b, { p, theme }, fans) {
  b.rbox(1.55, 0.78, 1.55, 0.08, { pos: [p.x, 0.39, p.z], color: theme.facility2, metal: 0.8, rough: 0.35 });
  for (let k = 0; k < 6; k++) {
    b.box(1.35, 0.035, 0.02, { pos: [p.x, 0.16 + k * 0.09, p.z + 0.782], color: 0x0d0a22, rough: 0.9 });
  }
  b.torus(0.58, 0.05, { pos: [p.x, 0.82, p.z], rot: [Math.PI / 2, 0, 0], color: theme.facility, metal: 0.9, rough: 0.3, rs: 36 });
  b.cyl(0.55, 0.55, 0.02, 32, { pos: [p.x, 0.785, p.z], color: 0x0b0820, rough: 0.95 });
  for (let k = 0; k < 4; k++) b.box(1.16, 0.018, 0.018, { pos: [p.x, 0.92, p.z], rot: [0, (k * Math.PI) / 4, 0], color: theme.facility, metal: 0.9, rough: 0.35 });
  b.box(0.3, 0.1, 0.02, { pos: [p.x - 0.45, 0.62, p.z + 0.785], color: theme.accent, em: 0.9 });
  fans?.push({ pos: new THREE.Vector3(p.x, 0.83, p.z), r: 0.52, speed: 5 });
}

export function fibreFrame(b, { p, theme, rng }) {
  for (const dx of [-0.7, 0.7]) b.rbox(0.14, 1.3, 0.5, 0.03, { pos: [p.x + dx, 0.65, p.z], color: theme.facility2, metal: 0.85, rough: 0.3 });
  for (let k = 0; k < 4; k++) {
    const y = 0.25 + k * 0.3;
    b.box(1.3, 0.04, 0.42, { pos: [p.x, y, p.z], color: theme.facility, metal: 0.75, rough: 0.4 });
    for (let j = 0; j < 9; j++) {
      const x = p.x - 0.52 + j * 0.13;
      b.box(0.07, 0.09, 0.06, { pos: [x, y + 0.07, p.z + 0.19], color: 0x0e0b28 });
      b.box(0.025, 0.025, 0.012, { pos: [x, y + 0.07, p.z + 0.225], color: rng.next() < 0.5 ? theme.led : 0xc77dff, em: 1.5 });
    }
  }
  const cols = [0x8b5cff, 0x35c8ff, 0xff6ad5, 0x52f2c4];
  for (let k = 0; k < 5; k++) {
    const x0 = rng.range(-0.55, 0.55), x1 = rng.range(-0.55, 0.55);
    b.tube([[p.x + x0, rng.range(0.3, 1.2), p.z + 0.23], [p.x + (x0 + x1) / 2, rng.range(0.1, 0.6), p.z + rng.range(0.45, 0.7)], [p.x + x1, rng.range(0.3, 1.2), p.z + 0.23]], 0.018, { color: cols[k % 4], em: 0.7, rs: 5 });
  }
  b.box(1.54, 0.08, 0.56, { pos: [p.x, 1.34, p.z], color: theme.facility2, metal: 0.85, rough: 0.3 });
}

export function antennaMast(b, { p, theme, rng }) {
  b.rbox(1.0, 0.3, 1.0, 0.06, { pos: [p.x, 0.15, p.z], color: theme.facility2, metal: 0.8, rough: 0.35 });
  for (const [dx, dz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) {
    b.tube([[p.x + dx, 0.3, p.z + dz], [p.x + dx * 0.2, 1.75, p.z + dz * 0.2]], 0.028, { color: 0xc8c2f0, metal: 0.9, rough: 0.3 });
  }
  for (const y of [0.7, 1.15, 1.55]) b.torus(0.28 - y * 0.11, 0.015, { pos: [p.x, y, p.z], rot: [Math.PI / 2, 0, 0], color: 0xc8c2f0, metal: 0.9, rs: 8 });
  for (let k = 0; k < 2; k++) {
    const a = rng.range(0, Math.PI * 2);
    b.group({ pos: [p.x + Math.cos(a) * 0.22, 1.0 + k * 0.4, p.z + Math.sin(a) * 0.22], rot: [0, -a + Math.PI / 2, 0] }, () => {
      b.cyl(0.24, 0.1, 0.1, 16, { rot: [Math.PI / 2, 0, 0], color: 0xe4dfff, metal: 0.5, rough: 0.35 });
      b.cyl(0.015, 0.015, 0.16, 6, { pos: [0, 0, 0.1], rot: [Math.PI / 2, 0, 0], color: theme.accent, em: 0.5 });
    });
  }
  b.sphere(0.07, { pos: [p.x, 1.82, p.z], color: 0xff5aa0, em: 2 });
}

export function pressureTank(b, { p, theme, rng }) {
  b.cyl(0.52, 0.52, 0.85, 20, { pos: [p.x - 0.2, 0.62, p.z], color: 0x8b7a68, metal: 0.8, rough: 0.45 });
  b.dome(0.52, { pos: [p.x - 0.2, 1.045, p.z], scale: [1, 0.55, 1], color: 0x8b7a68, metal: 0.8, rough: 0.45 });
  for (const y of [0.35, 0.85]) b.torus(0.53, 0.03, { pos: [p.x - 0.2, y, p.z], rot: [Math.PI / 2, 0, 0], color: theme.facility, metal: 0.9, rough: 0.35, rs: 30 });
  for (const [dx, dz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) b.cyl(0.05, 0.07, 0.22, 8, { pos: [p.x - 0.2 + dx, 0.11, p.z + dz], color: theme.facility, metal: 0.8 });
  b.tube([[p.x - 0.2, 1.3, p.z], [p.x + 0.35, 1.4, p.z], [p.x + 0.62, 1.0, p.z + 0.2], [p.x + 0.62, 0.0, p.z + 0.2]], 0.07, { color: 0xc47a2c, metal: 0.75, rough: 0.4 });
  b.torus(0.13, 0.022, { pos: [p.x + 0.66, 0.7, p.z + 0.32], color: 0xd8402a, metal: 0.6, rough: 0.5, rs: 20 });
  b.box(0.04, 0.3, 0.02, { pos: [p.x - 0.2, 0.62, p.z + 0.53], color: rng.next() < 0.5 ? 0x7dffb0 : theme.led, em: 1.2 });
}

export function plcCabinets(b, { p, theme, rng }) {
  for (const dx of [-0.4, 0.4]) {
    const h = rng.range(0.95, 1.3);
    b.rbox(0.66, h, 0.62, 0.035, { pos: [p.x + dx, h / 2 + 0.04, p.z - 0.18], color: 0x9a8a72, metal: 0.55, rough: 0.55 });
    b.box(0.56, h - 0.22, 0.02, { pos: [p.x + dx, h / 2 + 0.06, p.z + 0.14], color: theme.facility, metal: 0.7, rough: 0.45 });
    for (let j = 0; j < 3; j++) b.cyl(0.035, 0.035, 0.03, 10, { pos: [p.x + dx - 0.14 + j * 0.14, h - 0.12, p.z + 0.16], rot: [Math.PI / 2, 0, 0], color: [0x55ff88, 0xffc22a, 0xff4030][j], em: rng.next() < 0.7 ? 1.6 : 0.2 });
    for (let j = 0; j < 6; j++) b.box(0.4, 0.014, 0.012, { pos: [p.x + dx, 0.2 + j * 0.05, p.z + 0.156], color: 0x0e0a09 });
    b.box(0.3, 0.14, 0.015, { pos: [p.x + dx, h * 0.62, p.z + 0.156], color: 0x2a9d6a, em: 0.7 });
  }
  // hazard stripes along the plinth
  for (let k = 0; k < 9; k++) b.box(0.13, 0.04, 0.24, { pos: [p.x - 0.68 + k * 0.17, 0.02, p.z + 0.5], rot: [0, 0.6, 0], color: k % 2 ? 0x191210 : 0xf2b21f, rough: 0.7 });
  b.tube([[p.x - 0.4, 1.0, p.z - 0.5], [p.x, 1.35, p.z - 0.62], [p.x + 0.4, 1.0, p.z - 0.5]], 0.045, { color: 0x2b2320, rough: 0.6 });
}

export function gearbox(b, { p, theme }, fans) {
  b.rbox(1.45, 0.4, 1.15, 0.08, { pos: [p.x, 0.2, p.z], color: theme.facility2, metal: 0.8, rough: 0.45 });
  const gear = (x, y, z, r, color) => {
    b.cyl(r, r, 0.12, 24, { pos: [x, y, z], rot: [Math.PI / 2, 0, 0], color, metal: 0.85, rough: 0.4 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      b.box(r * 0.24, r * 0.2, 0.12, { pos: [x + Math.cos(a) * r * 1.07, y + Math.sin(a) * r * 1.07, z], rot: [0, 0, a + Math.PI / 2], color, metal: 0.85, rough: 0.4 });
    }
    b.cyl(r * 0.3, r * 0.3, 0.18, 12, { pos: [x, y, z], rot: [Math.PI / 2, 0, 0], color: theme.facility, metal: 0.9 });
  };
  gear(p.x - 0.28, 0.78, p.z + 0.2, 0.38, 0xb08858);
  gear(p.x + 0.31, 0.68, p.z + 0.2, 0.22, 0x8d9096);
  b.cyl(0.24, 0.24, 0.8, 16, { pos: [p.x + 0.2, 0.62, p.z - 0.3], rot: [0, 0, Math.PI / 2], color: 0x5c6a78, metal: 0.85, rough: 0.35 });
  for (let k = 0; k < 6; k++) b.torus(0.25, 0.018, { pos: [p.x - 0.1 + k * 0.12, 0.62, p.z - 0.3], rot: [0, Math.PI / 2, 0], color: 0xb45a28, metal: 0.7, rough: 0.4, rs: 24 });
  b.sphere(0.05, { pos: [p.x + 0.62, 0.45, p.z + 0.5], color: theme.led, em: 1.8 });
  fans?.push({ pos: new THREE.Vector3(p.x - 0.55, 0.42, p.z - 0.3), r: 0.24, speed: 7 });
}
