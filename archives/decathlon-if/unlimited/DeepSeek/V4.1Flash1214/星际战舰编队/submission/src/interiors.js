// Four walk-in concept spaces inside the flagship, all built from the same
// integer voxel grid as the fleet: bridge, core atrium, through-hangar and
// energy loading gallery.
import { MeshBuilder } from './engine.js';
import { PAL, uploadBuilder } from './models.js';
import { C, mixC, clamp, TAU } from './math.js';

// ===========================================================================
// 1. Bridge — ~132 x 132 footprint, 62 tall, panoramic forward window
// ===========================================================================
export function buildBridge() {
  const m = new MeshBuilder();
  const P = PAL;
  const W = C('#283d51');
  const WM = C('#3b556c');
  const WL = C('#6f8da5');
  const FD = C('#12212f');
  const FD2 = C('#1c3144');

  // Floor decks and raised side platforms.
  m.box(0, -32.5, 1, 132, 5, 136, P.deep, 0, 0.5, 0.46);
  m.box(0, -28.8, 1, 68, 1.6, 126, FD, 0, 0.35, 0.52);
  m.box(0, -28.2, 1, 34, 1.2, 118, FD2, 0, 0.36, 0.5);
  for (let z = -56; z <= 56; z += 16) {
    m.box(0, -27.2, z, 58, 0.9, 2.2, W, 0, 0.4, 0.46);
    m.box(0, -27.1, z, 4.0, 1.0, 4.0, P.gold, 0.12, 0.7, 0.34);
  }
  for (const s of [-1, 1]) {
    // Mid platform top at y = -20.
    m.box(s * 45, -23.4, -7, 22, 6.4, 104, P.steelDark, 0, 0.48, 0.46);
    m.box(s * 45, -19.8, -7, 21.5, 1.5, 102, FD2, 0, 0.34, 0.52);
    m.box(s * 45, -17.8, -55, 22, 2.2, 7, P.shell2, 0, 0.4, 0.48);
    m.box(s * 45, -17.8, 41, 22, 2.2, 7, P.shell2, 0, 0.4, 0.48);
    // Outer upper balcony top at y = -4.
    m.box(s * 61.5, -8, -14, 7, 6, 92, P.steelDark, 0, 0.48, 0.46);
    m.box(s * 60.8, -4.6, -14, 7, 1.3, 90, FD2, 0, 0.34, 0.52);
    m.box(s * 57.2, -5.8, -14, 2.8, 6.5, 90, P.steel, 0, 0.45, 0.44);
    m.box(s * 55.8, -1.5, -14, 2.2, 2.3, 88, P.gold, 0.08, 0.7, 0.34);
    m.box(s * 56.3, -9.5, -14, 1.6, 2.2, 84, P.cyan, 0.62, 0.05, 0.4);
    // Under-platform support brackets.
    for (let z = -48; z <= 34; z += 20) {
      m.box(s * 52, -24.5, z, 13, 8, 7, P.deep, 0, 0.55, 0.42);
      m.box(s * 52, -20.5, z, 10, 3.2, 9, P.goldDark, 0, 0.62, 0.4);
      m.box(s * 61, -11.5, z, 8, 6, 10, P.deep, 0, 0.55, 0.42);
      m.box(s * 61, -1.2, z, 3.5, 4.0, 3.5, P.gold, 0.1, 0.7, 0.34);
    }
    // Low stair blocks from the central deck up to the side platform.
    for (let i = 0; i < 4; i++) {
      m.box(s * (31.5 + i * 3.4), -26.2 + i * 1.65, -36, 3.8, 3.2 + i * 3.3, 16, i % 2 ? P.steel : P.steelDark, 0, 0.48, 0.46);
      m.box(s * (31.5 + i * 3.4), -24.2 + i * 1.65, -36, 3.2, 0.9, 13, FD2, 0, 0.36, 0.5);
      m.box(s * (31.5 + i * 3.4), -20.0 + i * 1.65, -28.2, 3.0, 1.1, 1.6, P.cyan, 0.55, 0.05, 0.4);
    }
  }

  // Walls: deep base, ribs, panels and light channels.
  for (const s of [-1, 1]) {
    m.box(s * 66.5, 0, 1, 6, 62, 136, W, 0, 0.46, 0.48);
    m.box(s * 63.4, -25, 1, 1.8, 8, 132, P.deep, 0, 0.52, 0.44);
    m.box(s * 63.5, 26, 1, 2.2, 7, 132, P.deep, 0, 0.52, 0.44);
    m.box(s * 63.3, 14.5, 1, 2.0, 3.0, 128, P.gold, 0.08, 0.7, 0.34);
    for (let z = -57; z <= 57; z += 19) {
      m.box(s * 64.1, -1, z, 4.4, 58, 4.2, P.steel, 0, 0.46, 0.44);
      m.box(s * 61.9, 4, z, 2.4, 34, 2.6, P.deep, 0, 0.56, 0.42);
      m.box(s * 61.4, 10, z, 1.5, 14, 1.8, (Math.round((z + 57) / 19) % 3 === 0) ? P.amber : P.cyan, 0.58, 0.05, 0.4);
      m.box(s * 62.9, 23, z, 3.1, 4.0, 5.0, P.shell2, 0, 0.4, 0.48);
      m.box(s * 62.4, 23.2, z, 2.4, 2.2, 3.4, P.cyan, 0.65, 0.05, 0.38);
    }
    // Recessed wall bays with vertical data bands.
    for (const z of [-38, -4, 29]) {
      m.box(s * 63.8, 4, z, 2.0, 22, 22, P.deep, 0, 0.54, 0.42);
      m.box(s * 62.5, 4, z, 0.9, 18, 17, WM, 0, 0.4, 0.46);
      m.box(s * 62.0, 8, z - 5, 0.9, 4.5, 3.0, P.cyan, 0.7, 0.05, 0.4);
      m.box(s * 62.0, 1, z + 4, 0.9, 2.0, 7.0, P.amber, 0.6, 0.05, 0.4);
      m.box(s * 62.0, -2, z - 3, 0.9, 2.2, 5.0, P.cyanDeep, 0.5, 0.05, 0.4);
    }
    // Long horizontal light seams at upper wall.
    for (const z of [-46, -12, 22, 46]) {
      m.box(s * 62.8, 18.8, z, 1.2, 2.0, 22, P.cyan, 0.52, 0.05, 0.4);
      m.box(s * 62.8, -13.5, z, 1.2, 1.6, 18, P.amber, 0.42, 0.05, 0.4);
    }
    // Tall angled support pillars.
    for (const z of [-49, 34]) {
      m.box(s * 53.2, 0, z, 10, 59, 9.5, P.steelDark, 0, 0.46, 0.46);
      m.box(s * 50.5, 0, z, 5.0, 57, 6.8, P.steel, 0, 0.44, 0.46);
      m.box(s * 49.0, 0, z, 2.2, 55, 4.2, P.deep, 0, 0.56, 0.42);
      m.box(s * 48.0, 0, z, 1.3, 48, 1.9, P.cyan, 0.6, 0.05, 0.4);
      for (const y of [-22, -8, 7, 21]) {
        m.box(s * 53.5, y, z, 12, 3.6, 11.5, P.shell2, 0, 0.4, 0.48);
        m.box(s * 48.2, y, z, 3.0, 2.3, 7.4, P.gold, 0.08, 0.7, 0.34);
      }
      m.box(s * 54.0, 25.0, z, 14, 5.0, 13, P.deep, 0, 0.52, 0.42);
    }
  }

  // Front panoramic window wall: deep frame, sill, lintel, slim mullions.
  m.box(0, -27, 65.8, 132, 9, 9, P.steelDark, 0, 0.46, 0.46);
  m.box(0, 26.5, 65.8, 132, 10, 9, P.steelDark, 0, 0.46, 0.46);
  m.box(0, -20.4, 63.2, 104, 4.8, 5.5, P.shell, 0, 0.4, 0.48);
  m.box(0, 20.5, 63.2, 104, 4.4, 5.5, P.shell, 0, 0.4, 0.48);
  m.box(0, 19.2, 61.2, 106, 2.1, 2.8, P.gold, 0.08, 0.7, 0.34);
  m.box(0, -16.8, 61.6, 102, 1.7, 2.8, P.cyan, 0.75, 0.05, 0.4);
  m.box(0, 24.0, 63.0, 92, 2.2, 3.0, P.cyan, 0.6, 0.05, 0.4);
  for (const s of [-1, 1]) {
    // Side jambs (wide, stepped).
    m.box(s * 57.5, 2, 65.0, 17, 59, 10, P.steel, 0, 0.44, 0.46);
    m.box(s * 51.0, 2, 62.4, 8.5, 47, 7.0, P.shell2, 0, 0.4, 0.48);
    m.box(s * 47.0, 3, 61.0, 3.4, 39, 4.0, P.gold, 0.08, 0.7, 0.34);
    m.box(s * 46.2, 3, 60.2, 1.5, 30, 2.2, P.cyan, 0.72, 0.05, 0.4);
    m.box(s * 52.0, 27.5, 64.0, 20, 8, 12, P.deep, 0, 0.52, 0.42);
    m.box(s * 40, -24.5, 64.0, 20, 6, 8, P.deep, 0, 0.52, 0.42);
    m.box(s * 39, -21.5, 61.8, 14, 2.6, 4.0, P.shell2, 0, 0.4, 0.46);
    // Slim mullions, kept sparse so the fleet reads through the glass.
    m.box(s * 21, 1.5, 63.4, 2.8, 35, 3.2, P.steel, 0, 0.45, 0.44);
    m.box(s * 21, 1.5, 62.2, 1.3, 33, 1.7, P.cyan, 0.7, 0.05, 0.4);
    m.box(s * 21, 18.5, 62.0, 4.2, 3.4, 4.6, P.gold, 0.08, 0.7, 0.34);
    // Lower sill consoles facing the window.
    m.box(s * 35, -22.0, 54.0, 20, 3.8, 10, P.steelDark, 0, 0.48, 0.46);
    m.box(s * 35, -19.2, 54.5, 17, 1.8, 8.2, P.steel, 0, 0.44, 0.44);
    m.box(s * 35, -17.5, 55.2, 15, 2.2, 1.2, s < 0 ? P.cyan : P.amber, 0.8, 0.05, 0.4);
    m.box(s * 35, -17.0, 51.2, 12, 1.2, 4.0, P.cyan, 0.55, 0.05, 0.4);
  }

  // Ceiling and cross beams.
  m.box(0, 32.5, 1, 133, 5, 137, P.deep, 0, 0.5, 0.46);
  m.box(0, 29.6, 1, 128, 1.8, 132, WM, 0, 0.42, 0.48);
  for (const z of [-52, -29, -6, 17, 40, 55]) {
    // Top chord, broad under-beam panel and a narrow dropped central spine. The
    // undersides are back-lit and ribbed so they read as architecture, not a canopy.
    m.box(0, 27.0, z, 122, 3.4, 4.0, P.steel, 0, 0.46, 0.44);
    m.box(0, 24.9, z, 86, 2.2, 4.8, P.steelDark, 0, 0.48, 0.42);
    m.box(0, 23.78, z, 78, 0.7, 4.4, P.cyanDeep, 0.30, 0.08, 0.42);
    m.box(0, 23.25, z, 48, 1.2, 3.8, P.steelDark, 0, 0.48, 0.42);
    m.box(0, 22.25, z, 38, 0.9, 2.8, P.cyan, 0.43, 0.05, 0.4);
    m.box(0, 22.65, z, 9, 1.5, 3.5, P.gold, 0.1, 0.7, 0.34);
    for (const x of [-36, -18, 18, 36]) {
      m.box(x, 23.35, z, 1.7, 1.2, 4.5, P.steel, 0, 0.46, 0.44);
      m.box(x, 22.75, z, 2.9, 0.6, 4.7, P.goldDark, 0.06, 0.64, 0.38);
    }
    // Under-beam side coves, ribs and practical downlights.
    for (const x of [-57, -44, 44, 57]) {
      m.box(x, 23.9, z, 8.5, 3.4, 5.0, P.steelDark, 0, 0.46, 0.42);
      m.box(x, 21.9, z, 5.2, 1.2, 2.4, P.cyan, 0.4, 0.05, 0.4);
      m.box(x, 21.8, z, 2.4, 1.5, 3.4, P.gold, 0.08, 0.7, 0.34);
    }
    m.box(0, 26.0, z - 2.6, 86, 1.0, 1.2, P.goldDark, 0.05, 0.64, 0.38);
    m.box(0, 25.8, z + 2.6, 74, 0.8, 1.0, P.shell2, 0, 0.4, 0.46);
    for (const s of [-1, 1]) {
      m.box(s * 45, 24.6, z, 15, 7.2, 5.6, P.steelDark, 0, 0.46, 0.44);
      m.box(s * 33, 25.2, z, 9, 4.4, 4.4, P.shell2, 0, 0.4, 0.48);
      m.box(s * 28, 22.0, z, 5.0, 4.2, 4.2, P.deep, 0, 0.55, 0.42);
      m.box(s * 28, 19.9, z, 2.8, 1.4, 3.0, P.amber, 0.64, 0.05, 0.4);
    }
  }
  // Ceiling coffers, lighting troughs and structural ribs (visible from below).
  for (const zc of [-41, -18, 5, 28.5, 48]) {
    m.box(0, 28.55, zc, 124, 1.1, 11.2, P.steel, 0, 0.46, 0.44);
    // Broad, softly back-lit ceiling panel; ribs and practical strips sit proud of it.
    m.box(0, 27.72, zc, 114, 0.45, 9.6, P.cyanDeep, 0.27, 0.08, 0.42);
    m.box(0, 27.75, zc, 26, 0.36, 8.4, P.goldDark, 0.14, 0.5, 0.44);
    m.box(0, 27.9, zc, 9.0, 1.0, 9.4, P.deep, 0, 0.52, 0.4);
    m.box(0, 27.25, zc, 7.0, 0.9, 8.4, P.cyan, 0.43, 0.05, 0.4);
    m.box(0, 27.9, zc, 20.0, 1.0, 2.0, P.goldDark, 0.04, 0.64, 0.38);
    for (const x of [-52, -34, 34, 52]) {
      m.box(x, 27.95, zc, 2.8, 1.1, 10.6, P.shell2, 0, 0.4, 0.46);
      m.box(x, 27.35, zc, 8.2, 0.8, 7.4, P.deep, 0, 0.54, 0.4);
      m.box(x, 26.95, zc, 5.8, 0.8, 6.0, x < 0 ? P.cyan : P.amber, 0.56, 0.05, 0.4);
    }
    for (const x of [-44, -22, 22, 44]) {
      m.box(x, 27.5, zc, 1.3, 1.4, 10.4, P.goldDark, 0.04, 0.64, 0.38);
    }
  }

  // Central stepped command dais and holographic hub.
  m.box(0, -26.4, 4, 38, 4.2, 38, P.steelDark, 0, 0.48, 0.46);
  m.box(0, -24.3, 4, 38, 1.0, 29, P.steel, 0, 0.44, 0.44);
  m.box(0, -24.3, 4, 29, 1.0, 38, P.steel, 0, 0.44, 0.44);
  m.box(0, -22.4, 4, 31, 4.0, 31, P.steelDark, 0, 0.48, 0.46);
  m.box(0, -20.4, 4, 31, 1.0, 23, P.shell2, 0, 0.4, 0.46);
  m.box(0, -20.4, 4, 23, 1.0, 31, P.shell2, 0, 0.4, 0.46);
  m.box(0, -18.3, 4, 24, 3.6, 24, P.steel, 0, 0.46, 0.44);
  m.box(0, -16.5, 4, 24, 1.0, 17, P.shell2, 0, 0.4, 0.46);
  m.box(0, -16.5, 4, 17, 1.0, 24, P.shell2, 0, 0.4, 0.46);
  m.box(0, -14.2, 4, 16, 3.6, 16, P.deep, 0, 0.5, 0.42);
  m.box(0, -12.0, 4, 12.5, 1.8, 12.5, P.goldDark, 0, 0.64, 0.38);
  m.box(0, -10.8, 4, 10.0, 1.2, 10.0, P.cyan, 0.42, 0.05, 0.36);
  m.box(0, -9.6, 4, 5.5, 1.2, 5.5, P.cyanSoft, 0.46, 0.05, 0.34);
  // Inlaid tactical grid on the emitter table under the drifting holo fleet.
  for (let gi = -1; gi <= 1; gi++) {
    m.box(gi * 3.0, -10.0, 4, 0.36, 0.42, 8.8, P.deep, 0, 0.58, 0.4);
    m.box(0, -10.0, 4 + gi * 3.0, 8.8, 0.42, 0.36, P.deep, 0, 0.58, 0.4);
  }
  for (const [gx, gz] of [[-4.55, 0.0], [4.55, 0.0], [-4.55, 8.0], [4.55, 8.0]]) {
    m.box(gx, -9.96, gz, 1.1, 0.5, 1.1, P.gold, 0.08, 0.7, 0.34);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + TAU / 16;
    const cx = Math.cos(a) * 15.5, cz = 4 + Math.sin(a) * 15.5;
    m.box(cx, -14.8, cz, 4.8, 2.8, 4.8, P.steel, 0, 0.48, 0.44);
    m.box(cx, -12.9, cz, 2.6, 1.5, 2.6, P.cyan, 0.82, 0.05, 0.36);
  }
  // Hub-facing consoles on the middle tier.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.52;
    const cx = Math.cos(a) * 19.5, cz = 4 + Math.sin(a) * 19.5;
    m.box(cx, -16.4, cz, 6.8, 4.2, 6.8, P.steelDark, 0, 0.48, 0.44);
    m.box(cx, -13.6, cz, 5.8, 1.6, 5.8, P.steel, 0, 0.44, 0.44);
    m.box(cx, -12.2, cz, 4.8, 1.0, 2.2, i % 2 ? P.amber : P.cyan, 0.82, 0.05, 0.38);
    m.box(cx, -11.3, cz - 1.8, 4.2, 3.2, 0.9, P.cyan, 0.62, 0.05, 0.38);
  }
  // Gold trident emblem inlaid on the front edge of the dais.
  m.box(0, -21.8, 22.7, 3.2, 3.6, 1.2, P.gold, 0.12, 0.72, 0.32);
  for (const s of [-1, 1]) {
    m.box(s * 5.0, -21.3, 22.7, 3.2, 2.4, 1.2, P.gold, 0.12, 0.72, 0.32);
    m.box(s * 8.0, -20.7, 22.7, 2.2, 1.6, 1.2, P.gold, 0.12, 0.72, 0.32);
  }

  // Consoles along the side platforms and upper balcony.
  const consoleZ = [-46, -34, -22, -10, 2, 14, 26, 36];
  for (const s of [-1, 1]) {
    for (let i = 0; i < consoleZ.length; i++) {
      const z = consoleZ[i];
      const alt = i % 3;
      // Mid-tier console.
      m.box(s * 45.3, -17.6, z, 9.4, 4.8, 9.4, P.steelDark, 0, 0.48, 0.44);
      m.box(s * 43.6, -15.0, z, 8.6, 1.5, 8.4, P.steel, 0, 0.44, 0.44);
      m.box(s * 42.0, -12.8, z, 1.2, 4.6, 8.2, P.deep, 0, 0.54, 0.4);
      m.box(s * 41.2, -12.2, z, 0.9, 3.4, 6.8, alt === 0 ? P.amber : (alt === 1 ? P.cyan : P.cyanSoft), 0.86, 0.05, 0.36);
      m.box(s * 40.6, -12.2, z, 0.5, 1.0, 4.6, alt === 2 ? P.amber : P.white, 0.8, 0.05, 0.34);
      m.box(s * 42.6, -13.8, z - 3.3, 1.0, 4.0, 0.8, P.gold, 0.08, 0.7, 0.32);
      m.box(s * 42.6, -13.8, z + 3.3, 1.0, 4.0, 0.8, P.gold, 0.08, 0.7, 0.32);
      // A low stool-less equipment pedestal behind each console (abstract hardware, no figures).
      m.box(s * 49.5, -17.2, z + 4.8, 5.2, 5.6, 4.0, P.deep, 0, 0.54, 0.42);
      m.box(s * 49.2, -13.8, z + 4.8, 4.0, 1.2, 3.0, P.amber, 0.55, 0.05, 0.38);
      if (i % 2 === 0) {
        m.box(s * 47.7, -11.3, z, 6.8, 0.9, 6.2, P.steel, 0, 0.44, 0.44);
        m.box(s * 45.7, -7.4, z, 1.2, 7.0, 6.2, P.deep, 0, 0.54, 0.4);
        m.box(s * 44.9, -7.0, z, 0.8, 5.4, 5.2, alt === 0 ? P.cyan : P.amber, 0.8, 0.05, 0.36);
        m.box(s * 44.2, -2.8, z, 2.2, 2.4, 3.4, P.gold, 0.08, 0.7, 0.34);
      }
      // Upper balcony console row (every other bay).
      if (i % 2 === 1) {
        m.box(s * 60.6, -2.6, z + 4, 6.2, 4.2, 8.4, P.steelDark, 0, 0.48, 0.44);
        m.box(s * 59.2, -0.6, z + 4, 5.4, 1.3, 7.4, P.steel, 0, 0.44, 0.44);
        m.box(s * 57.9, 1.8, z + 4, 1.0, 4.2, 7.0, P.deep, 0, 0.54, 0.4);
        m.box(s * 57.1, 2.2, z + 4, 0.8, 3.0, 5.7, alt === 0 ? P.cyan : P.amber, 0.85, 0.05, 0.36);
        // Handrail segments in front of the console.
        m.box(s * 56.0, -1.0, z + 4, 2.2, 5.0, 1.8, P.steel, 0, 0.44, 0.44);
        m.box(s * 55.6, 1.8, z + 4, 1.5, 1.5, 4.8, P.gold, 0.06, 0.7, 0.34);
      }
    }
    // Long gold rails along the front of each tier.
    m.box(s * 51.0, -3.4, -14, 2.2, 2.2, 88, P.gold, 0.06, 0.7, 0.34);
    m.box(s * 38.5, -13.8, -7, 1.8, 1.8, 94, P.goldDark, 0, 0.62, 0.38);
    for (let z = -53; z <= 25; z += 13) {
      m.box(s * 55.3, -1.5, z, 2.2, 6.0, 2.2, P.steel, 0, 0.45, 0.44);
      m.box(s * 55.0, 2.2, z, 3.2, 2.2, 3.2, P.cyanSoft, 0.55, 0.05, 0.4);
      m.box(s * 37.6, -12.2, z, 2.4, 5.2, 2.4, P.steel, 0, 0.45, 0.44);
      m.box(s * 37.2, -8.8, z, 3.0, 2.0, 3.0, P.amber, 0.55, 0.05, 0.4);
    }
  }

  // Hanging display panels and projection stacks around the hub.
  const panelDefs = [
    { x: 0, y: 14.2, z: -30, w: 30, h: 10.5, c: P.cyan, dir: 1 },
    { x: -53, y: 19.0, z: -20, w: 14, h: 6.2, c: P.cyan, dir: 1 },
    { x: 30, y: 12.5, z: -17, w: 20, h: 8.0, c: P.amber, dir: 1 },
    { x: -52, y: 20.0, z: 6, w: 14, h: 6.0, c: P.amber, dir: 1 },
    { x: 28, y: 18.8, z: 11, w: 17, h: 7.0, c: P.cyan, dir: 1 },
    { x: 0, y: 20.0, z: -4, w: 15, h: 5.2, c: P.cyanSoft, dir: 1 },
  ];
  for (const p of panelDefs) {
    // Suspended from ceiling by thin beams.
    m.box(p.x, p.y + p.h * 0.5 + 1.2, p.z, p.w + 2.4, 1.9, 2.2, P.deep, 0, 0.54, 0.4);
    m.box(p.x, p.y - p.h * 0.5 - 1.2, p.z, p.w + 2.4, 1.9, 2.2, P.goldDark, 0, 0.62, 0.38);
    m.box(p.x - p.w * 0.5 - 1.1, p.y, p.z, 2.2, p.h, 2.2, P.steel, 0, 0.46, 0.42);
    m.box(p.x + p.w * 0.5 + 1.1, p.y, p.z, 2.2, p.h, 2.2, P.steel, 0, 0.46, 0.42);
    m.box(p.x, p.y, p.z, p.w, p.h, 1.0, C('#102636'), 0.2, 0.25, 0.3);
    m.box(p.x, p.y, p.z + 0.75, p.w - 2.0, p.h - 2.0, 0.7, p.c, 0.42, 0.05, 0.4);
    // Data bars over the glow surface.
    const rows = Math.max(2, Math.floor(p.h / 2.5));
    for (let r = 0; r < rows; r++) {
      const yy = p.y - p.h * 0.5 + 1.7 + r * (p.h - 3.2) / Math.max(1, rows - 1);
      const len = (p.w - 5) * (0.28 + 0.55 * ((r * 7 + Math.round(p.x)) % 5) / 5);
      m.box(p.x - (p.w - 4.4) * 0.5 + len * 0.5, yy, p.z + 1.25, len, 0.75, 0.5, r % 3 === 0 ? P.amberHi : P.white, 0.75, 0.05, 0.34);
    }
    // Suspension cables.
    m.box(p.x - p.w * 0.35, (p.y + p.h * 0.5 + 28.2) * 0.5, p.z, 0.9, 28.2 - (p.y + p.h * 0.5 + 1.8), 0.9, P.steelDark, 0, 0.5, 0.42);
    m.box(p.x + p.w * 0.35, (p.y + p.h * 0.5 + 28.2) * 0.5, p.z, 0.9, 28.2 - (p.y + p.h * 0.5 + 1.8), 0.9, P.steelDark, 0, 0.5, 0.42);
  }
  // Big central overhead display ring above the hub (voxel octagon).
  const ringY = 22.0, ringR = 15.5;
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * TAU + TAU / 16;
    const a1 = a0 + TAU / 8;
    const ax = Math.cos(a0) * ringR, az = 4 + Math.sin(a0) * ringR;
    const bx = Math.cos(a1) * ringR, bz = 4 + Math.sin(a1) * ringR;
    const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz);
    const horiz = Math.abs(dx) > Math.abs(dz);
    m.box(mx, ringY, mz, horiz ? len : 2.6, 2.4, horiz ? 2.6 : len, P.steelDark, 0, 0.5, 0.42);
    m.box(mx, ringY - 1.6, mz, horiz ? len * 0.72 : 1.0, 1.2, horiz ? 1.0 : len * 0.72, i % 2 ? P.cyan : P.amber, 0.68, 0.05, 0.4);
    m.box(ax, ringY, az, 3.8, 4.0, 3.8, P.gold, 0.08, 0.7, 0.34);
    m.box(mx, ringY + 3.2, mz, horiz ? len * 0.7 : 2.0, 2.0, horiz ? 2.0 : len * 0.7, P.shell2, 0, 0.4, 0.46);
    // Suspension stays to ceiling.
    m.box(ax * 0.85, 25.5, 4 + (az - 4) * 0.85, 1.1, 7.5, 1.1, P.steel, 0, 0.5, 0.42);
  }

  // Rear wall: deep ribs, vertical light channels, trident crest.
  m.box(0, 0, -66.5, 132, 62, 6, W, 0, 0.46, 0.48);
  m.box(0, 0, -62.8, 116, 52, 1.6, P.deep, 0, 0.52, 0.44);
  for (const x of [-50, -32, 32, 50]) {
    m.box(x, 0, -61.2, 6, 58, 4.4, P.steel, 0, 0.46, 0.44);
    m.box(x, 4, -58.4, 1.5, 31, 1.8, x < 0 ? P.cyan : P.amber, 0.62, 0.05, 0.4);
    m.box(x, 22, -58.2, 7.4, 4.0, 4.6, P.shell2, 0, 0.4, 0.46);
    m.box(x, -23, -58.2, 8.2, 4.2, 4.6, P.goldDark, 0, 0.62, 0.38);
  }
  // Trident crest (three stepped prongs around a central spine).
  m.box(0, 6, -59.0, 5.4, 28, 2.2, P.gold, 0.16, 0.72, 0.32);
  m.box(0, 20, -59.0, 8.2, 4.0, 2.4, P.goldHi, 0.25, 0.7, 0.3);
  for (const s of [-1, 1]) {
    m.box(s * 8, 1, -59.0, 4.6, 16, 2.2, P.gold, 0.16, 0.72, 0.32);
    m.box(s * 12, 11, -59.0, 9.6, 4.6, 2.2, P.gold, 0.16, 0.72, 0.32);
    m.box(s * 17, 16, -59.0, 4.2, 11, 2.2, P.goldHi, 0.2, 0.7, 0.3);
    m.box(s * 17, 22, -59.0, 5.0, 4.0, 2.4, P.cyan, 0.8, 0.05, 0.38);
    m.box(s * 12, -11, -59.0, 9.0, 4.0, 2.0, P.cyan, 0.58, 0.05, 0.38);
    m.box(s * 22, 1, -59.0, 3.4, 8, 2.0, P.cyanDeep, 0.45, 0.05, 0.38);
  }
  // Rear lower bank of equipment racks.
  for (const x of [-42, -21, 0, 21, 42]) {
    m.box(x, -25.6, -57.0, 13, 5.2, 7, P.deep, 0, 0.54, 0.42);
    m.box(x, -24.2, -53.3, 10, 1.8, 1.0, x % 2 ? P.cyan : P.amber, 0.7, 0.05, 0.38);
    m.box(x, -26.8, -53.3, 10, 1.0, 0.8, P.gold, 0.08, 0.7, 0.32);
  }
  // Open ceiling truss above the front window.
  for (const s of [-1, 1]) {
    m.box(s * 38, 22.7, 59, 42, 3.2, 4.2, P.steel, 0, 0.46, 0.44);
    m.box(s * 38, 24.6, 59, 28, 1.8, 2.4, P.goldDark, 0, 0.62, 0.38);
  }

  return {
    mesh: uploadBuilder(m),
    hub: [0, -9, 4],
    windowCenter: [0, 3, 62],
    bounds: { x: 66, yMin: -30, yMax: 30, zMin: -64, zMax: 64 },
  };
}

// ===========================================================================
// 2. Core atrium — ~250 wide, 250 tall multi-tier vault around a breathing core
// ===========================================================================
export function buildCore() {
  const m = new MeshBuilder();
  const P = PAL;
  const W = C('#1b2d3f');
  const WM = C('#324b61');
  const WL = C('#62849c');
  const FD = C('#152839');
  const FD2 = C('#20384c');

  // Floor and ceiling slabs.
  m.box(0, -131, 0, 268, 6, 278, P.deep, 0, 0.5, 0.46);
  m.box(0, -127.2, 0, 258, 2.2, 268, FD, 0, 0.36, 0.5);
  m.box(0, 131, 0, 268, 6, 278, P.deep, 0, 0.5, 0.46);
  m.box(0, 127.2, 0, 258, 2.2, 268, W, 0, 0.42, 0.46);
  // Floor concentric guide strips and core well.
  for (const r of [46, 70, 96]) {
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * TAU;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const horiz = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a));
      const len = (Math.hypot(Math.cos(a), Math.sin(a)) * TAU * r) / 32;
      m.box(x, -125.8, z, horiz ? len * 0.95 : 1.8, 0.8, horiz ? 1.8 : len * 0.95, r === 96 ? P.goldDark : P.cyanDeep, r === 96 ? 0.05 : 0.42, 0.5, 0.4);
    }
  }
  m.box(0, -125.0, 0, 58, 4.6, 58, P.steelDark, 0, 0.48, 0.44);
  m.box(0, -122.0, 0, 42, 2.6, 42, P.steel, 0, 0.45, 0.44);
  m.box(0, -119.6, 0, 30, 2.3, 30, P.goldDark, 0, 0.64, 0.38);

  // Rear and side walls with deep pilasters and recessed light bays.
  m.box(0, 0, -139, 268, 264, 7, W, 0, 0.46, 0.48);
  for (const s of [-1, 1]) {
    m.box(s * 134, 0, 0, 8, 264, 278, W, 0, 0.46, 0.48);
    for (const z of [-112, -70, -28, 16, 60, 104]) {
      m.box(s * 128.0, 0, z, 9, 254, 8.5, P.steelDark, 0, 0.46, 0.46);
      m.box(s * 123.4, 0, z, 3.2, 232, 3.4, P.deep, 0, 0.56, 0.42);
      m.box(s * 121.4, 14, z, 1.6, 56, 1.8, (Math.round(z) % 3 === 0) ? P.amber : P.cyan, 0.58, 0.05, 0.4);
      for (const y of [-88, -46, -2, 42, 88]) {
        m.box(s * 124.4, y, z, 5.0, 4.0, 9.5, P.shell2, 0, 0.4, 0.46);
        m.box(s * 121.2, y, z, 2.0, 2.2, 5.0, P.gold, 0.08, 0.7, 0.34);
      }
    }
    for (const y of [-86, -43, 0, 43, 86]) {
      m.box(s * 127.2, y, 0, 11, 7.5, 262, P.steel, 0, 0.46, 0.44);
      m.box(s * 121.3, y, 0, 2.2, 1.7, 244, P.gold, 0.06, 0.7, 0.34);
      m.box(s * 120.6, y - 4.0, 0, 1.6, 1.4, 228, P.cyan, 0.45, 0.05, 0.4);
    }
    // Huge wall veins of light.
    for (const z of [-92, -50, -8, 34, 76]) {
      m.box(s * 128.9, 0, z, 1.2, 170, 3.0, P.cyanDeep, 0.4, 0.05, 0.4);
      m.box(s * 128.2, 54, z + 7, 1.6, 23, 1.8, P.cyan, 0.52, 0.05, 0.4);
    }
  }
  // Rear wall structure.
  for (const x of [-104, -66, -28, 28, 66, 104]) {
    m.box(x, 0, -133.0, 9, 258, 8, P.steelDark, 0, 0.46, 0.46);
    m.box(x, 0, -128.2, 3.4, 236, 3.4, P.deep, 0, 0.56, 0.42);
    for (const y of [-88, -46, -2, 42, 88]) {
      m.box(x, y, -127.2, 10.5, 5.0, 8.5, P.shell2, 0, 0.4, 0.46);
      m.box(x, y, -122.6, 4.6, 2.7, 2.6, P.gold, 0.08, 0.7, 0.34);
    }
  }
  for (const y of [-90, -45, 0, 45, 90]) {
    m.box(0, y, -133, 262, 7.5, 8, P.steel, 0, 0.46, 0.44);
    m.box(0, y, -128.2, 244, 1.7, 2.2, P.gold, 0.06, 0.7, 0.34);
  }
  // Rear wall giant rib arches.
  for (const s of [-1, 1]) {
    m.box(s * 90, 0, -124.0, 18, 256, 14, P.steelDark, 0, 0.46, 0.46);
    m.box(s * 82.4, 0, -120.8, 5.0, 244, 5.0, P.deep, 0, 0.54, 0.42);
    m.box(s * 79.2, 8, -118.8, 1.9, 150, 2.4, P.cyan, 0.52, 0.05, 0.4);
    for (const y of [-88, -45, 0, 45, 88]) {
      m.box(s * 88.5, y, -117.0, 21, 6.2, 8.0, P.shell2, 0, 0.4, 0.46);
      m.box(s * 85.6, y, -112.4, 9.0, 2.8, 2.8, P.gold, 0.08, 0.7, 0.34);
    }
  }
  // Light bays on rear wall.
  for (const x of [-84, -47, -8, 30, 68]) {
    m.box(x, 24, -121.5, 24, 10, 1.6, P.cyanDeep, 0.35, 0.1, 0.4);
    m.box(x - 4, 24, -120.4, 10, 6.4, 1.2, P.cyan, 0.55, 0.05, 0.4);
    m.box(x, -48, -121.5, 20, 8, 1.4, P.amber, 0.38, 0.05, 0.4);
  }

  // Ceiling radial ribs around the top of the vault.
  for (const z of [-96, -48, 0, 48, 96]) {
    m.box(0, 125.0, z, 252, 7, 9.5, P.steel, 0, 0.46, 0.44);
    m.box(0, 120.7, z, 134, 2.2, 2.8, P.cyan, 0.55, 0.05, 0.4);
    for (const s of [-1, 1]) {
      m.box(s * 76, 123.4, z, 18, 5.0, 12.5, P.steelDark, 0, 0.48, 0.44);
      m.box(s * 76, 119.8, z, 8, 2.4, 8.5, P.goldDark, 0, 0.62, 0.38);
    }
  }

  // Central energy core shaft: cross-section glowing inner column.
  m.box(0, 0, 0, 16, 228, 16, P.deep2, 0, 0.56, 0.4);
  const segs = Math.floor(228 / 7.2);
  for (let i = 0; i < segs; i++) {
    const y = -108 + i * 7.2;
    const pulse = 0.5 + 0.5 * Math.sin(i * 1.7);
    const col = mixC(P.cyanDeep, P.cyanSoft, 0.35 + 0.55 * pulse);
    const bright = i % 9 === 0 ? P.white : (i % 3 === 0 ? P.cyanSoft : col);
    const em = 0.52 + 0.16 * pulse;
    m.box(0, y, 0, 15.2, 6.3, 15.2, bright, em, 0.02, 0.36);
    m.box(11.4, y, 0, 5.6, 6.1, 8.4, col, em * 0.85, 0.02, 0.38);
    m.box(-11.4, y, 0, 5.6, 6.1, 8.4, col, em * 0.85, 0.02, 0.38);
    m.box(0, y, 11.4, 8.4, 6.1, 5.6, col, em * 0.85, 0.02, 0.38);
    m.box(0, y, -11.4, 8.4, 6.1, 5.6, col, em * 0.85, 0.02, 0.38);
  }
  // Core collars, outer cage ribs and cage rings.
  for (let y = -100; y <= 100; y += 33.3) {
    m.box(0, y, 17.3, 25, 5.2, 5.0, P.steel, 0, 0.52, 0.42);
    m.box(0, y, -17.3, 25, 5.2, 5.0, P.steel, 0, 0.52, 0.42);
    m.box(17.3, y, 0, 5.0, 5.2, 25, P.steel, 0, 0.52, 0.42);
    m.box(-17.3, y, 0, 5.0, 5.2, 25, P.steel, 0, 0.52, 0.42);
    m.box(14.4, y, 14.4, 4.6, 5.6, 4.6, P.gold, 0.08, 0.7, 0.34);
    m.box(-14.4, y, 14.4, 4.6, 5.6, 4.6, P.gold, 0.08, 0.7, 0.34);
    m.box(14.4, y, -14.4, 4.6, 5.6, 4.6, P.gold, 0.08, 0.7, 0.34);
    m.box(-14.4, y, -14.4, 4.6, 5.6, 4.6, P.gold, 0.08, 0.7, 0.34);
  }
  const ribs = [
    [27, 0], [-27, 0], [0, 27], [0, -27],
    [19, 19], [-19, 19], [19, -19], [-19, -19],
  ];
  for (const [rx, rz] of ribs) {
    m.box(rx, 0, rz, 5.8, 226, 5.8, P.steelDark, 0, 0.52, 0.42);
    for (let y = -104; y <= 104; y += 29) {
      m.box(rx, y, rz, 7.6, 5.2, 7.6, P.steel, 0, 0.48, 0.44);
      m.box(rx, y + 10, rz, 3.0, 2.4, 3.0, P.gold, 0.08, 0.7, 0.34);
    }
  }
  for (const y of [-92, -60, -28, 4, 36, 68, 100]) {
    // Octagonal cage ring around the core.
    m.box(0, y, 29, 66, 4.4, 5.0, P.steel, 0, 0.5, 0.42);
    m.box(0, y, -29, 66, 4.4, 5.0, P.steel, 0, 0.5, 0.42);
    m.box(29, y, 0, 5.0, 4.4, 66, P.steel, 0, 0.5, 0.42);
    m.box(-29, y, 0, 5.0, 4.4, 66, P.steel, 0, 0.5, 0.42);
    m.box(21, y, 21, 8.0, 4.4, 8.0, P.deep, 0, 0.55, 0.4);
    m.box(-21, y, 21, 8.0, 4.4, 8.0, P.deep, 0, 0.55, 0.4);
    m.box(21, y, -21, 8.0, 4.4, 8.0, P.deep, 0, 0.55, 0.4);
    m.box(-21, y, -21, 8.0, 4.4, 8.0, P.deep, 0, 0.55, 0.4);
    m.box(0, y - 3.2, 29, 20, 1.6, 2.0, P.cyan, 0.66, 0.05, 0.4);
    m.box(0, y - 3.2, -29, 20, 1.6, 2.0, P.cyan, 0.66, 0.05, 0.4);
    m.box(29, y - 3.2, 0, 2.0, 1.6, 20, P.cyan, 0.66, 0.05, 0.4);
    m.box(-29, y - 3.2, 0, 2.0, 1.6, 20, P.cyan, 0.66, 0.05, 0.4);
  }
  // Top cap and crown.
  m.box(0, 112, 0, 52, 12, 52, P.steelDark, 0, 0.48, 0.44);
  m.box(0, 118.5, 0, 38, 5, 38, P.steel, 0, 0.46, 0.44);
  m.box(0, 121.2, 0, 26, 2.6, 26, P.cyan, 0.85, 0.05, 0.38);
  m.box(0, 113.0, 0, 34, 8, 34, P.deep, 0, 0.54, 0.42);
  for (const s of [-1, 1]) {
    m.box(s * 24, 116, 0, 8, 12, 10, P.goldDark, 0, 0.62, 0.38);
    m.box(0, 116, s * 24, 10, 12, 8, P.goldDark, 0, 0.62, 0.38);
  }

  // Multi-level annular platforms (front arc left open for the camera).
  const tiers = [-90, -45, 0, 45, 90];
  const N = 30;
  for (let ti = 0; ti < tiers.length; ti++) {
    const y = tiers[ti];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const deg = (a * 180) / Math.PI;
      // Front viewing gap from 50 to 130 degrees (where +Z is 90 degrees).
      if (deg > 48 && deg < 132) continue;
      const r = 88;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const arc = (TAU * r) / N * 1.06;
      const horiz = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a));
      const tile = (xx, yy, zz, wx, hy, wz, col, em = 0, met = 0.45, rough = 0.48) => {
        if (horiz) m.box(xx, yy, zz, 25, hy, wx, col, em, met, rough);
        else m.box(xx, yy, zz, wx, hy, 25, col, em, met, rough);
      };
      // tier body and top deck
      tile(x, y, z, arc, 6.8, 0, (i % 3 === 0) ? P.steel : WM, 0, 0.46, 0.46);
      tile(x, y + 4.0, z, arc * 0.98, 1.3, 0, (i % 4 === 0) ? WL : FD2, 0, 0.36, 0.5);
      // inner glowing rim at r≈64.5
      const rIn = 64.5;
      const xi = Math.cos(a) * rIn, zi = Math.sin(a) * rIn;
      const tileIn = (xx, yy, zz, wx, hy, wz, col, em = 0, met = 0.2, rough = 0.4) => {
        if (horiz) m.box(xx, yy, zz, 4.4, hy, wx, col, em, met, rough);
        else m.box(xx, yy, zz, wx, hy, 4.4, col, em, met, rough);
      };
      tileIn(xi, y + 2.8, zi, arc * 0.72, 2.0, 0, (i % 5 === 0) ? P.amber : P.cyan, 0.66, 0.05, 0.38);
      tileIn(xi, y + 0.5, zi, arc * 0.9, 4.0, 0, P.goldDark, 0, 0.62, 0.38);
      // outer edge rail and posts at r≈111
      if (i % 2 === 0) {
        const rOut = 112.2;
        const xo = Math.cos(a) * rOut, zo = Math.sin(a) * rOut;
        m.box(xo, y + 8.2, zo, 2.3, 10.2, 2.3, P.steel, 0, 0.48, 0.42);
        m.box(xo, y + 12.4, zo, 3.2, 2.5, 3.2, P.gold, 0.08, 0.7, 0.34);
        tile(xo, y + 12.0, zo, arc * 0.95, 1.1, 0, P.goldDark, 0, 0.64, 0.38);
      }
      // Heavy underside support brackets.
      if (i % 3 === 0) {
        tile(x, y - 6.5, z, arc * 0.66, 5.0, 0, P.deep, 0, 0.54, 0.42);
        m.box(x, y - 10.8, z, 5.4, 6.0, 5.4, P.steel, 0, 0.5, 0.42);
      }
    }
    // Deck trim strips and walkway lane markers.
    for (const s of [-1, 1]) {
      for (const zz of [-92, -70, -48, -26, -4, 18]) {
        if (ti % 2 === 0 && zz > -30) continue;
        m.box(s * 70, y + 5.2, zz, 8.5, 0.9, 2.0, P.gold, 0.12, 0.7, 0.32);
        m.box(s * 74, y + 5.1, zz + 7, 4.0, 1.0, 5.5, P.cyan, 0.48, 0.05, 0.4);
      }
    }
  }

  // Massive radial support beams from walls to core and platforms.
  for (let ti = 0; ti < tiers.length; ti++) {
    const y = tiers[ti];
    const levels = [
      { xa: 128, xb: 92, ya: y + 6, yb: y + 6, z: ti % 2 ? 0 : -100, w: 0.0 },
    ];
    // Wall-to-ring bridge on the rear side.
    m.box(0, y + 4.2, -111.5, 42, 5.2, 15, P.steelDark, 0, 0.48, 0.44);
    m.box(0, y + 7.0, -111.5, 38, 1.2, 9, FD2, 0, 0.36, 0.5);
    m.box(0, y + 7.7, -111.5, 32, 0.8, 1.5, P.cyan, 0.55, 0.05, 0.4);
    // Heavy diagonal strut stacks on alternating sides and heights.
    for (const s of [-1, 1]) {
      if ((ti + (s > 0 ? 1 : 0)) % 2 === 0) {
        m.box(s * 117, y - 2, 0, 26, 10, 14, P.deep, 0, 0.52, 0.42);
        m.box(s * 96, y - 6, 0, 26, 9, 13, P.steelDark, 0, 0.5, 0.44);
        m.box(s * 74, y - 10, 0, 22, 8, 12, P.steel, 0, 0.46, 0.44);
        m.box(s * 52, y - 13, 0, 20, 7, 11, P.deep, 0, 0.54, 0.42);
        m.box(s * 37, y - 15, 0, 12, 6, 9, P.steel, 0, 0.46, 0.44);
        m.box(s * 94, y - 10.8, 0, 36, 2.4, 3.2, P.gold, 0.1, 0.7, 0.32);
        m.box(s * 60, y - 15.6, 0, 14, 1.4, 3.0, P.cyan, 0.55, 0.05, 0.4);
      } else {
        m.box(s * 112, y - 1, -72, 22, 9, 12, P.deep, 0, 0.52, 0.42);
        m.box(s * 90, y - 5, -64, 26, 8, 12, P.steelDark, 0, 0.5, 0.44);
        m.box(s * 68, y - 9, -58, 24, 7, 11, P.steel, 0, 0.46, 0.44);
        m.box(s * 48, y - 12, -52, 22, 6, 10, P.deep, 0, 0.54, 0.42);
        m.box(s * 34, y - 14, -48, 13, 5, 9, P.steel, 0, 0.46, 0.44);
        m.box(s * 80, y - 9.2, -60, 30, 2.2, 3.0, P.gold, 0.1, 0.7, 0.32);
        m.box(s * 55, y - 13.8, -53, 15, 1.3, 2.8, P.cyan, 0.55, 0.05, 0.4);
      }
    }
    // Front-facing wall anchors (visible behind the platforms from camera).
    m.box(0, y - 1, -122, 40, 11, 16, P.steelDark, 0, 0.5, 0.44);
    m.box(0, y - 5.5, -110, 26, 7, 9, P.steel, 0, 0.46, 0.44);
    m.box(0, y - 9.5, -101, 14, 5, 6, P.steel, 0, 0.46, 0.44);
    m.box(0, y - 1.0, -113.4, 24, 2.0, 2.4, P.gold, 0.1, 0.7, 0.32);
  }
  // A few inner gantries reaching from side platforms toward the core cage.
  for (const [y, s] of [[-45, -1], [0, 1], [45, -1]]) {
    m.box(s * 63, y + 5.8, -34, 3.8, 1.5, 28, P.steelDark, 0, 0.48, 0.42);
    m.box(s * 63, y + 9.0, -45, 2.2, 5.6, 2.2, P.steel, 0, 0.46, 0.42);
    m.box(s * 63, y + 9.0, -22, 2.2, 5.6, 2.2, P.steel, 0, 0.46, 0.42);
    m.box(s * 49, y + 2.6, -34, 4.0, 6.2, 7.4, P.goldDark, 0, 0.62, 0.38);
    m.box(s * 46.6, y + 2.6, -34, 1.6, 3.6, 4.6, P.cyan, 0.72, 0.05, 0.38);
  }
  // Suspended instrument clusters in the upper vault.
  for (const [x, y, z, c] of [[-74, 84, -30, P.steelDark], [70, 70, 24, P.steel], [-58, 36, -72, P.deep], [62, 98, -54, P.steelDark]]) {
    m.box(x, y, z, 11, 22, 11, c, 0, 0.52, 0.42);
    m.box(x, y + 12, z, 7, 11, 7, P.steel, 0, 0.46, 0.44);
    m.box(x, y - 12, z, 6, 2.6, 6, P.cyan, 0.8, 0.05, 0.38);
    m.box(x, y - 2, z, 13.5, 2.4, 13.5, P.gold, 0.08, 0.7, 0.34);
    m.box(x, y + 19, z, 2, 12, 2, P.steelDark, 0, 0.5, 0.4);
  }

  return {
    mesh: uploadBuilder(m),
    coreCenter: [0, 0, 0],
    tierHeights: tiers,
    openFront: true,
  };
}

// Slow rotating cage rings for the core (drawn with animated matrices).
export function buildCoreRing(radius, tube, accentFreq = 4, seed = 0) {
  const m = new MeshBuilder();
  const P = PAL;
  const N = 18;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * TAU;
    const a1 = ((i + 1) / N) * TAU;
    const x0 = Math.cos(a0) * radius, z0 = Math.sin(a0) * radius;
    const x1 = Math.cos(a1) * radius, z1 = Math.sin(a1) * radius;
    const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz) * 1.05;
    const horiz = Math.abs(dx) > Math.abs(dz);
    const col = i % 3 === 0 ? P.shell : (i % 3 === 1 ? P.steelDark : P.steel);
    if (horiz) {
      m.box(mx, 0, mz, len, tube, tube, col, 0, 0.48, 0.44);
      m.box(mx, tube * 0.5 + 1.2, mz, len * 0.58, 1.8, tube * 0.5, (i % accentFreq === 0) ? P.amber : P.cyan, 0.82, 0.05, 0.38);
      m.box(mx, -tube * 0.5 - 1.0, mz, len * 0.82, 1.4, tube * 0.4, P.deep, 0, 0.55, 0.4);
    } else {
      m.box(mx, 0, mz, tube, tube, len, col, 0, 0.48, 0.44);
      m.box(mx, tube * 0.5 + 1.2, mz, tube * 0.5, 1.8, len * 0.58, (i % accentFreq === 0) ? P.amber : P.cyan, 0.82, 0.05, 0.38);
      m.box(mx, -tube * 0.5 - 1.0, mz, tube * 0.4, 1.4, len * 0.82, P.deep, 0, 0.55, 0.4);
    }
    if (i % 3 === 0) {
      m.box(x0, 0, z0, tube * 1.35, tube * 1.3, tube * 1.35, P.goldDark, 0, 0.64, 0.38);
      m.box(x0, tube * 0.8, z0, tube * 0.7, tube * 0.6, tube * 0.7, P.shell2, 0, 0.4, 0.46);
    }
  }
  return { mesh: uploadBuilder(m) };
}

// ===========================================================================
// 3. Through-hangar — a ~400 long launch gallery with berths, gantries, deep hatch
// ===========================================================================
export function buildHangar() {
  const m = new MeshBuilder();
  const P = PAL;
  const W = C('#223446');
  const WM = C('#385167');
  const WL = C('#7895a9');
  const FD = C('#192c3d');
  const FD2 = C('#253c50');

  // Floor, ceiling and outer hull envelope.
  m.box(0, -28, 4, 132, 7, 424, P.deep, 0, 0.5, 0.46);
  m.box(0, 31.5, 4, 132, 7, 424, P.deep, 0, 0.5, 0.46);
  for (const s of [-1, 1]) {
    // Solid outer wall behind the berth alcoves.
    m.box(s * 65, 0, 4, 8, 66, 424, W, 0, 0.46, 0.48);
    m.box(s * 68.6, 0, 4, 2.2, 60, 420, P.deep, 0, 0.52, 0.44);
    m.box(s * 69.5, 18, 4, 1.5, 3.0, 416, P.gold, 0.08, 0.7, 0.34);
    m.box(s * 69.4, -12, 4, 1.6, 2.2, 410, P.cyanDeep, 0.42, 0.05, 0.4);
    for (let z = -198; z <= 206; z += 32) {
      m.box(s * 67.0, 0, z, 6.8, 62, 6.8, P.steel, 0, 0.46, 0.44);
      m.box(s * 63.3, 12, z, 2.6, 26, 3.4, P.deep, 0, 0.54, 0.42);
      m.box(s * 62.2, 17, z, 1.6, 11, 2.2, P.cyan, 0.56, 0.05, 0.4);
      for (const y of [-18, 15, 26]) {
        m.box(s * 64.6, y, z, 7.6, 3.8, 9.6, P.shell2, 0, 0.4, 0.46);
        m.box(s * 61.2, y, z, 2.2, 2.2, 5.5, P.gold, 0.08, 0.7, 0.34);
      }
    }
  }
  // Central floor deck and guide ways.
  for (let z = -194; z <= 198; z += 24) {
    m.box(0, -24.3, z, 32, 1.0, 22, (Math.round(z / 24) % 2 === 0) ? FD : FD2, 0, 0.36, 0.5);
    m.box(-17.2, -24.0, z, 5.2, 1.2, 16, P.steel, 0, 0.44, 0.46);
    m.box(17.2, -24.0, z, 5.2, 1.2, 16, P.steel, 0, 0.44, 0.46);
    // Repeating lane dashes.
    for (const x of [-7.2, 7.2]) {
      m.box(x, -23.5, z - 4, 1.5, 0.8, 7, (Math.round(z / 24) % 2 === 0) ? P.cyan : P.amber, 0.62, 0.05, 0.4);
      m.box(x, -23.5, z + 7, 1.5, 0.8, 3, P.cyanSoft, 0.32, 0.05, 0.4);
    }
    m.box(0, -23.6, z, 2.0, 0.8, 14, P.goldDark, 0.06, 0.66, 0.36);
    m.box(0, -23.7, z + 11, 12, 0.7, 1.4, P.steel, 0, 0.46, 0.44);
  }
  for (const s of [-1, 1]) {
    for (let z = -190; z <= 198; z += 18) {
      m.box(s * 27, -23.6, z, 1.6, 0.9, 9, P.amber, 0.5, 0.05, 0.4);
      m.box(s * 31.5, -23.4, z + 6, 9.0, 1.0, 11, P.steelDark, 0, 0.46, 0.44);
      m.box(s * 23.8, -20.8, z, 1.6, 2.0, 8, P.deep, 0, 0.54, 0.42);
      m.box(s * 24.4, -18.5, z, 1.0, 1.8, 6, P.cyanDeep, 0.45, 0.05, 0.4);
    }
  }
  // Dark floor channels and cross grates.
  for (const s of [-1, 1]) {
    m.box(s * 21.8, -23.2, 2, 4.0, 0.6, 396, P.deep2, 0, 0.56, 0.4);
    m.box(s * 21.8, -22.8, 2, 1.3, 0.7, 388, P.goldDark, 0.05, 0.66, 0.36);
  }

  // Six berths per side. The facade between bays carries armor frames.
  const bayZ = [158, 98, 38, -22, -82, -142];
  const bayCenters = [];
  for (const s of [-1, 1]) {
    // Upper cove fascia sits above the berth portals; the berths themselves remain
    // open recesses between their stepped portal frames.
    m.box(s * 50.2, 22, 4, 2.6, 9, 414, P.steel, 0, 0.46, 0.44);
    m.box(s * 49.2, 26, 4, 1.3, 2.2, 408, P.cyan, 0.52, 0.05, 0.4);
    m.box(s * 55.0, 20.0, 4, 5.0, 8.0, 416, W, 0, 0.46, 0.48);
    // Bulkhead returns at the two ends of the berth row.
    m.box(s * 55.0, -1.0, 195, 6.0, 48, 22, P.steelDark, 0, 0.48, 0.46);
    m.box(s * 55.0, -1.0, -188, 6.0, 48, 24, P.steelDark, 0, 0.48, 0.46);
    for (const z of bayZ) {
      bayCenters.push({ side: s, z, x: s * 45.2, y: -12.0 });
      // Recess back wall and dark ceiling of the berth.
      m.box(s * 61.0, -7, z, 2.0, 32, 50, P.deep2, 0, 0.58, 0.36);
      m.box(s * 56.4, -9, z, 10, 29, 48, P.black, 0, 0.58, 0.34);
      m.box(s * 57.0, 7.6, z, 12, 3.4, 50, P.deep, 0, 0.54, 0.4);
      m.box(s * 55.2, -22.0, z, 13, 2.0, 48, P.steelDark, 0, 0.5, 0.44);
      // Thick stepped bay portal.
      m.box(s * 48.6, 11.0, z, 8.8, 5.6, 56, P.shell2, 0, 0.4, 0.48);
      m.box(s * 47.0, 14.0, z, 5.6, 2.8, 47, P.shell, 0, 0.36, 0.48);
      m.box(s * 54.8, 15.8, z, 8.0, 3.6, 42, P.steel, 0, 0.46, 0.44);
      m.box(s * 49.4, -22.4, z, 10.5, 3.0, 55, P.steelDark, 0, 0.48, 0.44);
      m.box(s * 56.2, 10.2, z - 24.5, 12.5, 27, 5.2, P.shell2, 0, 0.4, 0.48);
      m.box(s * 56.2, 10.2, z + 24.5, 12.5, 27, 5.2, P.shell2, 0, 0.4, 0.48);
      m.box(s * 51.8, 7.0, z - 23.0, 4.0, 22, 5.8, P.steel, 0, 0.46, 0.44);
      m.box(s * 51.8, 7.0, z + 23.0, 4.0, 22, 5.8, P.steel, 0, 0.46, 0.44);
      m.box(s * 49.0, 5.0, z - 25.2, 1.6, 10.0, 2.2, P.amber, 0.85, 0.05, 0.38);
      m.box(s * 49.0, 5.0, z + 25.2, 1.6, 10.0, 2.2, P.amber, 0.85, 0.05, 0.38);
      m.box(s * 49.2, 8.3, z, 1.4, 1.8, 36, P.cyan, 0.72, 0.05, 0.38);
      m.box(s * 48.8, -20.0, z, 2.0, 1.8, 40, P.amber, 0.56, 0.05, 0.4);
      // Gold trim and bay number bars (abstract chevrons).
      m.box(s * 47.8, 16.2, z, 2.0, 1.8, 44, P.gold, 0.1, 0.7, 0.32);
      for (let k = -1; k <= 1; k++) {
        m.box(s * 46.4, 19.4, z + k * 5.0, 1.6, 2.2, 2.2, k === 0 ? P.amber : P.cyanSoft, 0.66, 0.05, 0.38);
      }
      // Landing pad glow and dock clamps.
      m.box(s * 52.4, -22.8, z, 10.0, 1.2, 30, P.steel, 0, 0.44, 0.44);
      m.box(s * 56.8, -17.0, z - 13, 6.0, 8.0, 5.2, P.steelDark, 0, 0.5, 0.44);
      m.box(s * 56.8, -17.0, z + 13, 6.0, 8.0, 5.2, P.steelDark, 0, 0.5, 0.44);
      m.box(s * 53.0, -13.0, z - 13, 2.6, 2.4, 3.0, P.amber, 0.8, 0.05, 0.4);
      m.box(s * 53.0, -13.0, z + 13, 2.6, 2.4, 3.0, P.amber, 0.8, 0.05, 0.4);
      // Overhead service rail and drooping bracket.
      m.box(s * 50.2, 16.0, z + 16, 3.0, 2.6, 18, P.steel, 0, 0.46, 0.44);
      m.box(s * 48.0, 13.4, z + 21, 5.6, 4.4, 5.2, P.shell2, 0, 0.4, 0.48);
      m.box(s * 45.4, 12.6, z + 21, 2.0, 2.0, 3.0, P.cyan, 0.7, 0.05, 0.38);
    }
  }

  // Overhead transverse gantry bridges (truss-like stepped beams).
  const gantryZ = [186, 128, 68, 8, -52, -112, -170];
  for (let gi = 0; gi < gantryZ.length; gi++) {
    const z = gantryZ[gi];
    m.box(0, 24.0, z, 132, 5.4, 11, P.steelDark, 0, 0.48, 0.44);
    m.box(0, 27.0, z, 100, 3.0, 8.4, P.shell2, 0, 0.38, 0.48);
    m.box(0, 19.6, z, 76, 3.8, 8.6, P.steel, 0, 0.46, 0.44);
    for (const s of [-1, 1]) {
      m.box(s * 49, 18.0, z, 22, 12.5, 13.5, P.steelDark, 0, 0.46, 0.46);
      m.box(s * 54.5, 14.4, z, 11, 6.4, 12.0, P.shell2, 0, 0.4, 0.48);
      m.box(s * 33.5, 22.3, z, 14, 5.6, 9.0, P.shell, 0, 0.38, 0.48);
      m.box(s * 30.5, 25.0, z, 7.5, 5.0, 10.0, P.deep, 0, 0.52, 0.42);
      m.box(s * 29.0, 20.2, z, 4.2, 1.9, 6.6, P.cyan, 0.72, 0.05, 0.38);
      // Stepped diagonal haunch.
      m.box(s * 39, 22.2, z, 9, 3.6, 8.2, P.deep, 0, 0.54, 0.42);
      m.box(s * 44.5, 20.4, z, 6.0, 3.0, 7.0, P.goldDark, 0, 0.62, 0.38);
      // Hanging maintenance arm (abstract pincer, off-centre).
      if (gi % 2 === 0) {
        m.box(s * 24, 15.5, z + 4.0, 3.2, 9.0, 3.2, P.steel, 0, 0.46, 0.42);
        m.box(s * 21.0, 10.5, z + 4.0, 8.0, 2.6, 3.6, P.steelDark, 0, 0.5, 0.44);
        m.box(s * 17.0, 8.8, z + 4.0, 2.6, 5.4, 3.0, P.shell2, 0, 0.4, 0.46);
        m.box(s * 15.0, 6.2, z + 4.0, 1.8, 2.2, 2.8, P.cyan, 0.8, 0.05, 0.38);
      }
    }
    m.box(0, 20.0, z, 16, 2.0, 4.4, P.cyan, 0.58, 0.05, 0.4);
    m.box(0, 22.2, z + 5.4, 24, 2.4, 1.8, P.gold, 0.08, 0.7, 0.32);
    m.box(0, 18.4, z - 4.2, 10, 2.8, 3.6, P.amber, 0.58, 0.05, 0.4);
  }
  // Two longitudinal spine beams under the ceiling, tying the gantries together.
  for (const s of [-1, 1]) {
    m.box(s * 30.5, 26.2, 4, 5.0, 4.2, 414, P.steel, 0, 0.46, 0.44);
    m.box(s * 30.5, 23.4, 4, 2.0, 1.8, 406, P.cyanDeep, 0.46, 0.05, 0.4);
    m.box(s * 36.5, 29.0, 4, 5.5, 2.2, 418, P.deep, 0, 0.52, 0.42);
    m.box(s * 43.0, 22.2, 4, 5.0, 3.8, 404, P.steelDark, 0, 0.48, 0.44);
    m.box(s * 43.0, 20.1, 4, 1.8, 1.4, 396, P.goldDark, 0.06, 0.66, 0.36);
    for (let z = -184; z <= 194; z += 28) {
      m.box(s * 41.2, 19.0, z, 5.4, 5.4, 5.4, P.shell2, 0, 0.4, 0.46);
      m.box(s * 40.0, 16.2, z, 2.6, 2.4, 3.0, P.amber, 0.72, 0.05, 0.38);
    }
  }
  // Upper ceiling conduits and vents.
  for (let z = -196; z <= 196; z += 16) {
    m.box(0, 28.6, z, 22, 2.2, 8, P.deep, 0, 0.52, 0.4);
    m.box(0, 27.3, z, 13, 1.2, 10, P.cyan, 0.42, 0.05, 0.4);
    m.box(-15.5, 28.8, z + 4, 5, 3.0, 12, P.steelDark, 0, 0.48, 0.42);
    m.box(15.5, 28.8, z + 4, 5, 3.0, 12, P.steelDark, 0, 0.48, 0.42);
  }

  // Wall-side abstract maintenance frames (static, bulky, non-humanoid).
  for (const s of [-1, 1]) {
    for (const z of [128, 68, 8, -52, -112]) {
      m.box(s * 51.5, 12.0, z + 18, 4.5, 17, 4.5, P.steel, 0, 0.46, 0.42);
      m.box(s * 46.0, 17.0, z + 18, 12.5, 3.6, 5.0, P.steelDark, 0, 0.5, 0.44);
      m.box(s * 40.0, 14.4, z + 18, 4.4, 7.2, 4.4, P.shell2, 0, 0.4, 0.46);
      m.box(s * 36.8, 10.0, z + 18, 3.0, 5.0, 3.0, P.deep, 0, 0.54, 0.42);
      m.box(s * 34.0, 8.0, z + 18, 5.0, 1.8, 4.0, P.goldDark, 0, 0.62, 0.38);
      m.box(s * 34.0, 8.8, z + 20, 2.0, 1.8, 2.0, P.cyan, 0.72, 0.05, 0.38);
    }
  }

  // Deep hatch at z = -172 with partially open iris leaves.
  m.box(0, -22.5, -172, 78, 7, 12, P.steelDark, 0, 0.48, 0.44);
  m.box(0, 22.5, -172, 78, 8, 12, P.steelDark, 0, 0.48, 0.44);
  m.box(-29.0, 0, -172, 16, 50, 12, P.steel, 0, 0.46, 0.44);
  m.box(29.0, 0, -172, 16, 50, 12, P.steel, 0, 0.46, 0.44);
  m.box(0, 27.5, -166.0, 58, 3.4, 5.0, P.shell2, 0, 0.4, 0.46);
  m.box(0, 17.0, -166.0, 46, 5.5, 5.0, P.deep, 0, 0.52, 0.42);
  m.box(0, -16.5, -166.0, 44, 5.0, 5.0, P.deep, 0, 0.52, 0.42);
  for (const s of [-1, 1]) {
    // Heavy door leaves with stepped iris corners, leaving a central opening.
    m.box(s * 21.0, 0, -170, 13.5, 38, 9, P.shell2, 0, 0.4, 0.48);
    m.box(s * 25.5, 0, -164.5, 7.5, 30, 5.4, P.shell, 0, 0.38, 0.48);
    m.box(s * 16.5, 0, -164.0, 4.0, 24, 4.0, P.goldDark, 0, 0.64, 0.38);
    m.box(s * 13.6, 0, -162.8, 1.8, 19, 2.4, P.cyan, 0.82, 0.05, 0.38);
    m.box(s * 28.0, 13.0, -160.8, 5.6, 3.6, 3.0, P.amber, 0.82, 0.05, 0.38);
    m.box(s * 28.0, -13.0, -160.8, 5.6, 3.6, 3.0, P.amber, 0.82, 0.05, 0.38);
    m.box(s * 40.0, 0, -166.0, 5.0, 55, 9.0, P.steel, 0, 0.46, 0.44);
    m.box(s * 42.0, 10.0, -161.0, 2.0, 24, 2.6, P.cyan, 0.6, 0.05, 0.4);
  }
  // Beyond the hatch: a wide illuminated second chamber and its portal.
  m.box(0, 0, -190.0, 76, 64, 3.0, P.deep2, 0, 0.56, 0.4);
  m.box(0, 0, -188.0, 38, 34, 2.2, P.cyanDeep, 0.34, 0.05, 0.38);
  m.box(0, 0, -186.4, 29, 25, 2.0, P.cyan, 0.34, 0.05, 0.36);
  m.box(0, 0, -185.0, 15, 12, 1.8, P.cyanSoft, 0.36, 0.05, 0.34);
  m.box(0, 0, -184.0, 7, 5, 1.6, P.white, 0.36, 0.02, 0.32);
  // Structural cross-frame splits the portal into four luminous panes.
  m.box(0, 0, -183.0, 2.4, 24, 1.8, P.steelDark, 0, 0.5, 0.42);
  m.box(0, 0, -183.0, 24, 2.4, 1.8, P.steelDark, 0, 0.5, 0.42);
  m.box(0, 0, -182.2, 4.2, 4.2, 1.2, P.gold, 0.12, 0.7, 0.32);
  // Bright floor lights leading into the portal.
  for (const z of [-156, -166, -176, -184]) {
    m.box(-9, -20.7, z, 0.9, 1.8, 5, P.cyan, 0.62, 0.05, 0.4);
    m.box(9, -20.7, z, 0.9, 1.8, 5, P.cyan, 0.62, 0.05, 0.4);
    m.box(0, -20.7, z + 3, 1.2, 1.8, 2, P.gold, 0.1, 0.7, 0.34);
  }

  // Entrance approach: huge bulkhead around the mouth plus a visor and cheek armor.
  const EZ = 208;
  // Bulkhead masses around the 54 x 35 opening.
  m.box(-56, 0, EZ, 60, 112, 14, P.shell2, 0, 0.42, 0.48);
  m.box(56, 0, EZ, 60, 112, 14, P.shell2, 0, 0.42, 0.48);
  m.box(0, 35, EZ, 52, 42, 14, P.shell, 0, 0.4, 0.48);
  m.box(0, -35, EZ, 52, 42, 14, P.steelDark, 0, 0.5, 0.44);
  m.box(0, 35, EZ - 9, 48, 34, 5, P.deep, 0, 0.54, 0.4);
  m.box(0, -35, EZ - 9, 48, 34, 5, P.deep, 0, 0.54, 0.4);
  // Wide upper/lower slabs and step-faceted corners.
  m.box(0, 52, EZ, 128, 14, 22, P.deep, 0, 0.52, 0.42);
  m.box(0, -52, EZ, 128, 14, 22, P.deep, 0, 0.52, 0.42);
  for (const s of [-1, 1]) {
    m.box(s * 80, 24, EZ + 6, 28, 44, 22, P.shell, 0, 0.38, 0.48);
    m.box(s * 87, 12, EZ + 10, 16, 24, 16, P.shell2, 0, 0.36, 0.48);
    m.box(s * 92, 2, EZ + 12, 8, 12, 10, P.gold, 0, 0.68, 0.36);
    m.box(s * 30, 0, EZ + 8, 9, 42, 12, P.shell2, 0, 0.4, 0.48);
    m.box(s * 36, 0, EZ + 10, 7, 46, 9, P.steel, 0, 0.46, 0.44);
    m.box(s * 25.4, 0, EZ + 12, 2.0, 36, 4.0, P.amber, 0.8, 0.05, 0.38);
    m.box(s * 31, 0, EZ + 14, 1.5, 31, 3.0, P.cyan, 0.7, 0.05, 0.4);
    m.box(s * 38, 18.8, EZ + 4, 10, 5.2, 8.0, P.deep, 0, 0.54, 0.42);
    m.box(s * 38, 20.5, EZ + 8.4, 6.0, 2.2, 2.4, P.cyan, 0.86, 0.05, 0.38);
    m.box(s * 38, -14, EZ + 5, 11, 4.0, 6.0, P.goldDark, 0, 0.62, 0.38);
    m.box(s * 64, 28, EZ + 5, 9, 12, 20, P.steel, 0, 0.48, 0.44);
    m.box(s * 64, -24, EZ + 5, 9, 9, 18, P.steelDark, 0, 0.48, 0.44);
    m.box(s * 68.6, 28, EZ + 8, 3.0, 8.0, 15, P.amber, 0.72, 0.05, 0.38);
    m.box(s * 69.4, 8, EZ + 10, 2.2, 34, 3.0, P.cyan, 0.62, 0.05, 0.4);
    // Outer hull shell fins around mouth.
    m.box(s * 100, -8, EZ - 2, 20, 70, 16, P.shell2, 0, 0.4, 0.48);
    m.box(s * 112, -18, EZ - 4, 8, 44, 12, P.shell, 0, 0.38, 0.48);
    m.box(s * 116, -18, EZ - 3, 3.2, 24, 6, P.gold, 0.04, 0.68, 0.36);
    m.box(s * 104, 30, EZ, 24, 14, 18, P.deep, 0, 0.54, 0.42);
  }
  // Lintel hood and sill markings.
  m.box(0, 25.8, EZ + 2, 47, 8.0, 14, P.shell2, 0, 0.4, 0.48);
  m.box(0, 22.6, EZ + 10, 42, 3.2, 8.0, P.gold, 0, 0.7, 0.34);
  m.box(0, 20.6, EZ + 14, 38, 1.8, 3.2, P.cyan, 0.86, 0.05, 0.38);
  m.box(0, -19.0, EZ + 4, 49, 5.6, 16, P.steelDark, 0, 0.48, 0.44);
  m.box(0, -16.8, EZ + 12, 44, 1.6, 5.8, P.amber, 0.72, 0.05, 0.4);
  m.box(0, 40.5, EZ + 8, 42, 3.6, 7.0, P.cyan, 0.56, 0.05, 0.4);
  // Long roof visor and side cheeks forming the approach tunnel.
  m.box(0, 42.0, 176, 96, 10, 46, P.shell2, 0, 0.4, 0.48);
  m.box(0, 36.5, 174, 62, 4.0, 38, P.deep, 0, 0.54, 0.42);
  m.box(0, 34.6, 176, 44, 1.6, 30, P.cyan, 0.58, 0.05, 0.4);
  for (const s of [-1, 1]) {
    m.box(s * 54, 16, 176, 10, 38, 42, P.shell, 0, 0.4, 0.48);
    m.box(s * 51.2, 12, 168, 5.4, 26, 28, P.steel, 0, 0.46, 0.44);
    m.box(s * 49.6, 12, 176, 2.2, 18, 22, P.cyan, 0.66, 0.05, 0.4);
    m.box(s * 60, 28, 170, 14, 10, 24, P.deep, 0, 0.54, 0.42);
    m.box(s * 58, 33, 174, 10, 3.6, 18, P.goldDark, 0, 0.62, 0.38);
    // Approach guide lights on the outer side walls.
    m.box(s * 58.8, 2, 158, 2.4, 4.0, 18, P.amber, 0.78, 0.05, 0.38);
    m.box(s * 58.8, -6, 140, 2.4, 3.0, 12, P.cyan, 0.62, 0.05, 0.4);
  }
  m.box(0, 46, 168, 66, 4.0, 16, P.deep, 0, 0.54, 0.42);
  m.box(0, 48.4, 170, 34, 3.0, 9, P.gold, 0.05, 0.68, 0.36);

  return {
    mesh: uploadBuilder(m),
    bayCenters,
    bayZ,
    mouth: { z: 208, halfWidth: 26, yMin: -16, yMax: 18 },
    deepPortal: [0, 0, -184],
  };
}

// ===========================================================================
// 4. Energy loading gallery — ~400 long, repeated mega-frames and luminous iris
// ===========================================================================
export function buildCorridor() {
  const m = new MeshBuilder();
  const P = PAL;
  const W = C('#1b2d3e');
  const WM = C('#34506a');
  const WL = C('#7895ac');
  const FD = C('#172838');
  const FD2 = C('#243b50');

  // Floor / ceiling slabs and outer walls.
  m.box(0, -40, 0, 132, 6, 420, P.deep, 0, 0.5, 0.46);
  m.box(0, -36.6, 0, 120, 1.6, 410, FD, 0, 0.36, 0.5);
  m.box(0, 40, 0, 132, 6, 420, P.deep, 0, 0.5, 0.46);
  m.box(0, 36.6, 0, 122, 1.8, 410, W, 0, 0.42, 0.46);
  for (const s of [-1, 1]) {
    m.box(s * 61, 0, 0, 10, 82, 420, W, 0, 0.46, 0.48);
    m.box(s * 55.4, 0, 0, 2.2, 72, 410, P.deep, 0, 0.52, 0.44);
    m.box(s * 53.8, 22, 0, 1.8, 3.2, 404, P.gold, 0.08, 0.7, 0.34);
    m.box(s * 53.6, -20, 0, 1.8, 2.4, 398, P.cyanDeep, 0.44, 0.05, 0.4);
    // Wall bay panels with light slots between portals.
    for (let z = -184; z <= 188; z += 46) {
      m.box(s * 53.5, 1, z + 23, 2.4, 26, 26, WM, 0, 0.4, 0.46);
      m.box(s * 52.3, 1, z + 23, 1.0, 19, 20, P.deep, 0, 0.54, 0.4);
      m.box(s * 51.6, 6, z + 16, 1.0, 11, 2.4, P.cyan, 0.6, 0.05, 0.4);
      m.box(s * 51.6, -2, z + 29, 1.0, 4.6, 5.0, P.amber, 0.55, 0.05, 0.4);
      m.box(s * 54.4, 32, z + 23, 5.2, 5.6, 34, P.steel, 0, 0.46, 0.44);
      m.box(s * 52.0, 31, z + 23, 2.0, 2.0, 26, P.goldDark, 0, 0.64, 0.38);
    }
    // Long top and bottom conduits.
    for (const y of [30.5, -31.0]) {
      m.box(s * 45, y, 0, 6.2, 5.2, 404, P.steelDark, 0, 0.48, 0.44);
      m.box(s * 42.0, y, 0, 2.4, 2.2, 400, P.goldDark, 0.05, 0.66, 0.38);
      m.box(s * 39.0, y, 0, 3.0, 2.6, 396, P.steel, 0, 0.46, 0.44);
    }
    // Lower deck shoulder.
    m.box(s * 41, -34.2, 0, 22, 3.0, 408, P.steelDark, 0, 0.48, 0.44);
    m.box(s * 41, -32.4, 0, 18, 1.0, 402, FD2, 0, 0.36, 0.5);
    for (let z = -190; z <= 190; z += 16) {
      m.box(s * 24.0, -33.2, z, 6.0, 1.3, 8.5, P.goldDark, 0.06, 0.64, 0.38);
      m.box(s * 28.6, -32.8, z + 5, 3.0, 1.2, 4.4, P.cyan, 0.58, 0.05, 0.4);
      m.box(s * 48.0, -28.0, z, 8.0, 4.0, 9.0, P.deep, 0, 0.54, 0.42);
      m.box(s * 47.5, -25.6, z, 3.0, 1.6, 5.0, P.steel, 0, 0.46, 0.44);
    }
  }
  // Ceiling track bundles and hanging cable trays.
  for (let z = -192; z <= 192; z += 12) {
    m.box(0, 34.6, z, 28, 3.2, 6.5, P.steelDark, 0, 0.5, 0.42);
    m.box(0, 32.5, z, 19, 1.4, 4.2, P.cyanDeep, 0.45, 0.05, 0.4);
    m.box(-20, 34.8, z + 3, 8, 2.6, 8, P.deep, 0, 0.54, 0.42);
    m.box(20, 34.8, z + 3, 8, 2.6, 8, P.deep, 0, 0.54, 0.42);
    m.box(-20, 32.8, z + 3, 3.4, 1.4, 4.4, P.amber, 0.55, 0.05, 0.4);
    m.box(20, 32.8, z + 3, 3.4, 1.4, 4.4, P.cyan, 0.55, 0.05, 0.4);
  }
  // Central floor trench: twin rails and continuous conduit.
  m.box(0, -28.8, 0, 32, 4.0, 408, P.black, 0, 0.55, 0.36);
  m.box(0, -29.5, 0, 12, 2.6, 400, P.deep, 0, 0.5, 0.4);
  for (const x of [-11.5, 11.5]) {
    m.box(x, -24.6, 0, 6.5, 5.0, 406, P.steelDark, 0, 0.48, 0.44);
    m.box(x, -21.6, 0, 4.2, 1.8, 400, P.steel, 0, 0.44, 0.44);
    m.box(x, -20.3, 0, 1.6, 1.2, 396, x < 0 ? P.cyan : P.amber, 0.7, 0.05, 0.4);
    m.box(x + Math.sign(x) * 4.0, -23.4, 0, 1.8, 2.4, 402, P.goldDark, 0, 0.64, 0.38);
  }
  for (let z = -196; z <= 196; z += 24) {
    m.box(0, -25.0, z, 36, 4.0, 5.0, P.steel, 0, 0.46, 0.44);
    m.box(0, -22.6, z, 20, 1.2, 3.4, P.deep, 0, 0.54, 0.4);
    m.box(0, -21.6, z, 8.0, 1.2, 2.0, P.gold, 0.08, 0.7, 0.34);
  }

  // Repeating giant portal frames.
  const portalZ = [186, 140, 94, 48, 2, -44, -90, -136, -176];
  for (let pi = 0; pi < portalZ.length; pi++) {
    const z = portalZ[pi];
    const accent = pi % 2 === 0 ? P.cyan : P.amber;
    for (const s of [-1, 1]) {
      // Outer massive pillar, inner bevels and deep slot.
      m.box(s * 44, -1, z, 22, 78, 14, WM, 0, 0.46, 0.46);
      m.box(s * 47, 12, z, 15, 28, 16, P.shell2, 0, 0.4, 0.48);
      m.box(s * 37.4, -1, z, 8.0, 70, 16, P.deep, 0, 0.54, 0.42);
      m.box(s * 33.0, 3, z, 4.2, 44, 12, P.steel, 0, 0.46, 0.44);
      m.box(s * 31.1, 7, z, 1.8, 29, 4.0, accent, 0.78, 0.05, 0.38);
      m.box(s * 30.6, 24, z, 2.2, 5.0, 8.0, P.gold, 0.1, 0.7, 0.32);
      m.box(s * 30.6, -18, z, 2.2, 4.4, 8.0, P.gold, 0.1, 0.7, 0.32);
      // Foot block and haunch.
      m.box(s * 45, -32, z, 25, 12, 21, P.deep, 0, 0.54, 0.42);
      m.box(s * 39.5, -25.2, z, 14, 5.0, 17, P.shell2, 0, 0.4, 0.46);
      m.box(s * 48.0, -17.6, z, 9.0, 4.0, 9.0, P.goldDark, 0, 0.62, 0.38);
      // Vertical cable ribs.
      m.box(s * 50.5, 12, z, 3.0, 48, 4.2, P.steelDark, 0, 0.48, 0.44);
      m.box(s * 49.2, 12, z, 1.4, 38, 2.4, P.gold, 0.06, 0.68, 0.36);
      for (const y of [-22, -6, 10, 26]) {
        m.box(s * 41.2, y, z, 16.5, 3.4, 17.5, P.steel, 0, 0.46, 0.44);
        m.box(s * 34.5, y, z, 4.4, 2.3, 10.5, P.gold, 0.08, 0.7, 0.34);
        m.box(s * 32.6, y, z, 2.2, 2.6, 5.0, P.shell2, 0, 0.4, 0.46);
      }
    }
    // Stepped top crossbeam spanning the void.
    m.box(0, 33.8, z, 112, 10, 14, WM, 0, 0.46, 0.46);
    m.box(0, 29.0, z, 74, 6.0, 12, P.steelDark, 0, 0.48, 0.44);
    m.box(0, 25.6, z + 1.2, 44, 3.4, 8.0, P.shell2, 0, 0.4, 0.46);
    m.box(0, 28.0, z + 6.4, 60, 2.2, 2.2, P.gold, 0.08, 0.7, 0.34);
    m.box(0, 23.8, z + 4.0, 28, 1.8, 2.2, accent, 0.82, 0.05, 0.38);
    // Hanging charge head over the central aisle.
    m.box(0, 19.2, z, 18, 10, 10, P.deep, 0, 0.54, 0.42);
    m.box(0, 14.0, z, 13, 5.0, 7.2, P.steel, 0, 0.46, 0.44);
    m.box(0, 11.2, z, 8.4, 3.0, 5.0, P.shell2, 0, 0.4, 0.46);
    m.box(0, 9.4, z, 4.8, 1.7, 3.4, accent, 0.85, 0.05, 0.38);
    for (const s of [-1, 1]) {
      m.box(s * 17.5, 22.6, z, 8.0, 3.2, 6.4, P.goldDark, 0, 0.62, 0.38);
      m.box(s * 22, 20.6, z, 4.0, 2.2, 4.0, P.steel, 0, 0.46, 0.44);
    }
  }

  // Tall loading pylons between frames, holding stacked luminous charge cells.
  for (let pi = 0; pi < portalZ.length - 1; pi++) {
    const z = (portalZ[pi] + portalZ[pi + 1]) * 0.5;
    for (const s of [-1, 1]) {
      const alt = (pi + (s > 0 ? 1 : 0)) % 2;
      const accent = alt ? P.amber : P.cyan;
      // Thick outer loading tower.
      m.box(s * 43.2, -7, z, 18, 49, 23, WM, 0, 0.46, 0.46);
      m.box(s * 45.5, 13.0, z, 13, 14, 26, P.shell2, 0, 0.4, 0.48);
      m.box(s * 40.0, 20.0, z, 11, 7.0, 27, P.shell, 0, 0.38, 0.48);
      m.box(s * 39.0, -28.0, z, 16, 10, 26, P.deep, 0, 0.54, 0.42);
      // Deep slot facing the aisle and stacked cells.
      m.box(s * 33.0, -4, z, 5.0, 44, 12, P.black, 0, 0.56, 0.36);
      m.box(s * 30.6, -4, z, 1.8, 40, 6.0, P.steelDark, 0, 0.5, 0.42);
      for (let k = 0; k < 6; k++) {
        const yy = -21 + k * 6.8;
        const cc = (k === 2 || k === 4) ? accent : (k % 2 ? P.cyanSoft : P.cyan);
        m.box(s * 30.2, yy, z, 3.8, 4.8, 8.2, cc, 0.64 + 0.07 * ((k + pi) % 2), 0.04, 0.36);
        m.box(s * 28.4, yy, z, 1.3, 1.7, 4.0, k % 2 ? P.cyanSoft : P.white, 0.5, 0.02, 0.34);
        m.box(s * 32.8, yy + 3.4, z, 6.5, 1.2, 10.0, P.goldDark, 0, 0.64, 0.38);
      }
      m.box(s * 33.4, 18.8, z, 7.2, 3.0, 15.0, P.gold, 0.08, 0.7, 0.32);
      m.box(s * 33.4, -26.8, z, 7.2, 3.0, 15.0, P.gold, 0.08, 0.7, 0.32);
      // Side armor plates and service pipes.
      m.box(s * 49.0, 4, z, 7.0, 36, 16, P.steel, 0, 0.46, 0.44);
      m.box(s * 52.0, 4, z, 3.2, 28, 11, P.shell2, 0, 0.4, 0.46);
      m.box(s * 53.8, 2, z, 1.8, 22, 4.0, accent, 0.58, 0.05, 0.4);
      m.box(s * 37.5, 24.6, z, 10.5, 5.4, 10.0, P.goldDark, 0, 0.62, 0.38);
      m.box(s * 37.5, 23.4, z + 4, 5.0, 2.8, 2.8, accent, 0.82, 0.05, 0.38);
      // Abstract upper conductor arm reaching toward the aisle.
      m.box(s * 27.0, 19.2, z + 3, 12, 4.4, 7.0, P.steel, 0, 0.46, 0.44);
      m.box(s * 20.5, 17.6, z + 3, 6.0, 5.4, 8.2, P.steelDark, 0, 0.48, 0.44);
      m.box(s * 16.5, 15.2, z + 3, 4.0, 4.4, 6.0, P.shell2, 0, 0.4, 0.46);
      m.box(s * 14.0, 13.2, z + 3, 2.8, 2.4, 4.0, accent, 0.86, 0.05, 0.38);
      m.box(s * 21.0, 14.0, z + 3, 10.6, 2.4, 3.2, P.goldDark, 0, 0.64, 0.38);
    }
  }

  // Suspended conductor arms hanging from the ceiling near alternating frames.
  for (const z of [117, 71, 25, -21, -67, -113, -157]) {
    for (const s of [-1, 1]) {
      m.box(s * 27, 31, z, 7, 10, 8, P.deep, 0, 0.54, 0.42);
      m.box(s * 25, 24.5, z, 5.2, 8, 6.2, P.steel, 0, 0.46, 0.44);
      m.box(s * 23.2, 19.2, z, 4.2, 5.2, 5.2, P.shell2, 0, 0.4, 0.46);
      m.box(s * 21.2, 16.0, z, 3.0, 2.4, 4.0, (z % 2 === 0) ? P.cyan : P.amber, 0.82, 0.05, 0.38);
      m.box(s * 24.0, 22.0, z, 6.4, 1.7, 4.0, P.goldDark, 0, 0.64, 0.38);
    }
  }

  // End wall and huge luminous iris chamber.
  m.box(0, 0, -203, 132, 84, 6, P.deep, 0, 0.52, 0.44);
  m.box(0, 0, -199.4, 78, 78, 4.0, P.black, 0, 0.58, 0.34);
  // Giant stepped iris frame centred on the aisle.
  const oct = [
    [0, 35, 98, 14], [0, -35, 98, 14],
    [38, 0, 14, 74], [-38, 0, 14, 74],
    [27, 27, 36, 16], [-27, 27, 36, 16], [27, -27, 36, 16], [-27, -27, 36, 16],
    [0, 25, 62, 9], [0, -25, 62, 9],
    [27, 0, 9, 48], [-27, 0, 9, 48],
    [19, 19, 24, 12], [-19, 19, 24, 12], [19, -19, 24, 12], [-19, -19, 24, 12],
  ];
  for (let i = 0; i < oct.length; i++) {
    const [ox, oy, ow, oh] = oct[i];
    const outer = i < 8;
    m.box(ox, oy, outer ? -190.5 : -186.5, ow, oh, outer ? 15 : 11, outer ? P.steelDark : P.steel, 0, 0.48, 0.44);
    if (outer) {
      m.box(ox, oy, -183.2, ow * 0.56, oh * 0.56, 3.0, P.shell2, 0, 0.4, 0.46);
    } else {
      m.box(ox, oy, -180.8, ow * 0.62, oh * 0.62, 2.6, P.goldDark, 0, 0.64, 0.38);
    }
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const rr = 23.5;
    const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
    const horiz = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a));
    m.box(px, py, -179.2, horiz ? 9.5 : 2.4, horiz ? 2.4 : 9.5, 4.0, i % 3 === 0 ? P.amber : P.cyan, 0.86, 0.05, 0.38);
  }
  // Deep glowing aperture.
  m.box(0, 0, -198.0, 32, 32, 3.0, P.cyanDeep, 0.42, 0.05, 0.38);
  m.box(0, 0, -195.0, 25, 25, 3.0, P.cyan, 0.6, 0.05, 0.36);
  m.box(0, 0, -192.0, 18, 18, 3.0, P.cyanSoft, 0.68, 0.05, 0.34);
  m.box(0, 0, -189.2, 8.0, 8.0, 3.0, P.white, 0.55, 0.0, 0.3);
  m.box(0, 0, -187.2, 3.4, 3.4, 2.2, P.white, 0.65, 0.0, 0.3);
  // Heavy conduits converging on the iris from both sides.
  for (const s of [-1, 1]) {
    m.box(s * 36, 28, -177, 26, 10, 12, P.steelDark, 0, 0.48, 0.44);
    m.box(s * 39, -28, -177, 22, 8, 12, P.steel, 0, 0.46, 0.44);
    m.box(s * 29, 29, -171, 9, 3.6, 3.2, P.cyan, 0.72, 0.05, 0.38);
    m.box(s * 36, -29, -171, 11, 3.2, 3.2, P.amber, 0.7, 0.05, 0.38);
    m.box(s * 46, 2, -181, 6.2, 42, 14, P.steelDark, 0, 0.48, 0.44);
    m.box(s * 42.5, 8, -174, 2.4, 26, 3.0, P.cyan, 0.6, 0.05, 0.4);
    m.box(s * 48, -16, -173, 8, 4.0, 5.0, P.goldDark, 0, 0.64, 0.38);
  }
  // Entrance wall behind camera (closes the hall).
  m.box(0, 0, 207, 132, 84, 6, P.deep, 0, 0.52, 0.44);
  m.box(0, 0, 201.4, 66, 58, 5, P.black, 0, 0.56, 0.35);
  m.box(0, 0, 199.4, 48, 36, 3.0, P.deep2, 0, 0.52, 0.4);
  m.box(0, 6, 197.8, 34, 2.0, 1.6, P.cyanDeep, 0.4, 0.05, 0.4);

  return {
    mesh: uploadBuilder(m),
    portalZ,
    iris: [0, 0, -187],
  };
}
