import { clamp, lerp, smoothstep, pulseWindow } from './prng.js';

// Curated Sunshower Japanese Harbor Palette (High-key, Sea-glass Cyan, Teal Shadows, Warm Gold Accents)
export const PALETTE = {
  skyZenith: 0xbae3ed,
  skyHorizon: 0xe8f7f8,
  skySunGlow: 0xfff8e2,
  fogColor: 0xdbf1f4,

  sunLight: 0xfff4d2,
  skyAmbient: 0xd0ebf1,
  groundBounce: 0x8cc2c8,
  shadowTeal: 0x2a6173,       // Deep sea-teal shadow (clean cold-warm contrast, never muddy gray/black)
  inkOutline: 0x244d5b,       // Crisp delicate blue-teal ink line

  concreteLight: 0xe5ebec,
  concreteMid: 0xcfd9db,
  concreteWet: 0xb7c6ca,
  seawallBlock: 0xbbc6c8,
  seawallTide: 0x587370,
  plinthTrim: 0x3b4f57,

  waterShallow: 0x72d4cf,
  waterMid: 0x43b1ab,
  waterDeep: 0x1f5b73,
  waterCrossSection: 0x4abbb5,
  foamWhite: 0xf5fdfd,

  boatWhite: 0xf6fbfb,
  boatDeck: 0xdce7e9,
  boatTrimBlue: 0x38839e,
  boatTrimTeal: 0x2e7e7e,
  boatRust: 0xb56444,

  hazardYellow: 0xf2c138,
  hazardBlack: 0x29343a,
  ropeOrange: 0xe36b3c,
  ropeWet: 0x7a2f19,
  lifebuoyOrange: 0xef6d38,
  raincoatYellow: 0xf5c842,
  brassGold: 0xffe38c,

  bollardBlack: 0x253036,
  lighthouseRed: 0xd95249,
  lighthouseWhite: 0xf7fbfb,
  woodWarm: 0xb98758,
  woodWeathered: 0x8c7b6b,
  roofTile: 0x475c67,
  foliageDark: 0x377668,
  foliageMid: 0x53977c,
  foliageLight: 0x7bbd90,
};

export const WORLD_CYCLE = 60.0; // Matches 60s tour cleanly and loops seamlessly in live mode

/**
 * Evaluates global sunshower weather state deterministically at time `t` (seconds).
 * Coordinates gusts, cloud passes, rain density, rainbow, and rare daytime lighthouse lamp
 * so at most ONE major atmospheric event happens at any moment (Section 10).
 */
export function evaluateWeather(t) {
  const tc = ((t % WORLD_CYCLE) + WORLD_CYCLE) % WORLD_CYCLE;

  // 1. Rain density: oscillates gently between light sunshower drizzle (0.27) and fuller sunshower (0.85)
  // Lulls around tc = 9..22s (cat strolls, faint rainbow arches high over sea) and 53..59s
  let rainDensity = 0.55
    - 0.27 * pulseWindow(tc, 8.5, 11.5, 19.5, 22.8)
    + 0.28 * pulseWindow(tc, 23.5, 26.5, 33.0, 36.8)
    - 0.16 * pulseWindow(tc, 52.5, 54.8, 58.2, 59.8);
  rainDensity = clamp(rainDensity, 0.26, 0.86);

  // 2. Very faint anime rainbow arches over outer sea sky when rain eases (tc = 10.8 .. 20.8s)
  const rainbowOpacity = 0.22 * pulseWindow(tc, 10.6, 13.0, 17.8, 20.8);

  // 3. Sea Gust (tc = 23.5 .. 31.8s): sweeps from outer sea (+X, -Z) toward quay & hillside (-X, +Z)
  const gust1Active = pulseWindow(tc, 23.5, 24.8, 29.2, 31.8);
  // Gust wave-front position advancing along axis (-0.76*x + 0.65*z) at 6.2 u/s
  const gust1Front = (tc - 23.5) * 6.2 - 21.0;

  // 4. Thin clouds drifting past the sun (10.3 薄云缓慢移过太阳，云影掠过底座):
  // Pass A (tc = 31.8 .. 37.4s): soft thin cloud shadow band glides across the base and recedes during Shot 8, re-brightening warehouse sunbeams!
  const cloudPassA = pulseWindow(tc, 31.8, 33.2, 35.8, 37.4) * 0.80;
  const cloudCenterA = lerp(-30, 32, clamp((tc - 31.6) / 5.8, 0, 1));

  // Pass B (tc = 47.2 .. 54.2s): rarer slightly thicker cloud pass + brief daytime lighthouse glow!
  const cloudPassB = pulseWindow(tc, 47.2, 48.8, 52.2, 54.2);
  const cloudCenterB = lerp(-32, 32, clamp((tc - 46.8) / 7.6, 0, 1));

  const usePassB = tc >= 45.0;
  const cloudEvent = usePassB ? cloudPassB : cloudPassA;
  const cloudCenter = usePassB ? cloudCenterB : cloudCenterA;

  // Rare daytime sky dimming that triggers the small breakwater lighthouse to light up once in daylight!
  const skyDimming = 0.34 * pulseWindow(tc, 48.2, 49.5, 52.2, 53.8);
  const lighthouseDayGlow = pulseWindow(tc, 48.6, 49.5, 52.4, 53.5);

  // Base steady gentle sea breeze
  const baseBreeze = 0.22 + 0.06 * Math.sin(t * 0.7) + 0.04 * Math.sin(t * 1.31);

  return {
    tc,
    rainDensity,
    rainbowOpacity,
    gust1Active,
    gust1Front,
    cloudEvent,
    cloudCenter,
    skyDimming,
    lighthouseDayGlow,
    baseBreeze,
  };
}

/**
 * Spatial wind strength at world position (x, z) at time t.
 * Sea gust originates from outer sea (+X, -Z) and propagates along (-0.76, +0.65)
 * so water ripples -> breakwater flags -> windsock -> quay nets/floats -> hillside trees react IN SEQUENCE!
 */
export function getWindAt(x, z, t, weather) {
  const w = weather || evaluateWeather(t);
  const proj = -0.76 * x + 0.65 * z;
  const distBehindFront = w.gust1Front - proj;
  let localGust = 0;
  if (w.gust1Active > 0.001 && distBehindFront > -2.5 && distBehindFront < 22.0) {
    const rise = smoothstep(-2.5, 3.2, distBehindFront);
    const fall = 1.0 - smoothstep(10.0, 22.0, distBehindFront);
    localGust = rise * fall * w.gust1Active * 0.88;
  }
  const flutter = 0.06 * Math.sin(t * 3.1 - proj * 0.35) + 0.04 * Math.sin(t * 5.3 - proj * 0.5);
  return {
    strength: w.baseBreeze + localGust + flutter * (0.4 + localGust),
    gustOnly: localGust,
    dirX: -0.76,
    dirZ: 0.65,
  };
}

/**
 * Spatial sunlight multiplier (0.36 .. 1.0) at world position (x, z) as thin clouds pass.
 */
export function getSunlightAt(x, z, weather) {
  if (weather.cloudEvent <= 0.001) return 1.0;
  const axis = -0.75 * x + 0.66 * z;
  const dist = Math.abs(axis - weather.cloudCenter);
  const bandShadow = (1.0 - smoothstep(4.5, 15.5, dist)) * weather.cloudEvent * 0.58;
  return clamp(1.0 - bandShadow, 0.36, 1.0);
}
