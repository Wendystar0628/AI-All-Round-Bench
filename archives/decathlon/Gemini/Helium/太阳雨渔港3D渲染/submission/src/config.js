// Core world layout, palette, and timing constants for the 44x44 diorama.

export const WORLD = {
  HALF: 22,          // Diorama spans [-22, +22] in X and Z (44m x 44m)
  SIZE: 44,
  WATER_Y: 0.0,
  QUAY_Y: 1.38,      // Concrete harbor deck top height
  PLATFORM_Y: 0.44,  // Low boarding platform height
  BREAKWATER_Y: 1.62,
  SEABED_BASE_Y: -3.45,
  PLINTH_BOTTOM_Y: -4.55,
  PLINTH_RIM_Y: -3.92,

  // L-shaped quay boundaries (approx 50% land / 50% water)
  // Foreground wide quay: x in [-22, 4], z in [7, 22]  (26 x 15 = 390 m²)
  // Inner west quay:      x in [-22, -4.5], z in [-12.2, 7] (17.5 x 19.2 = 336 m²)
  // Hillside back corner: x in [-22, -4.5], z in [-22, -12.2] (17.5 x 9.8 = 171.5 m²)
  // Short breakwater:     x in [-4.5, 5.8], z in [-15.4, -12.2] (10.3 x 3.2 = 33 m²)
  // Note: outer right-front notch carved for slipway so total water ≈ 50%+
  FORE_MAX_X: 4.0,
  FORE_MIN_Z: 7.0,
  WEST_MAX_X: -4.5,
  WEST_MIN_Z: -12.2,
  BW_MIN_X: -4.5,
  BW_MAX_X: 5.8,
  BW_MIN_Z: -15.4,
  BW_MAX_Z: -12.2,
  LIGHTHOUSE_POS: [5.8, 1.62, -13.8],

  // Slipway descending into water from +x face of foreground quay
  SLIPWAY: {
    x0: 4.0,
    x1: 8.6,
    z0: 12.2,
    z1: 17.6,
    y0: 1.38,
    y1: -0.52,
  },

  // Steps & low boarding platform along inner-east edge of foreground quay (facing +x)
  STEPS: {
    x0: 2.0,
    x1: 4.0,
    z0: 7.0,
    z1: 10.2,
    platX0: 4.0,
    platX1: 5.5,
    platZ0: 7.0,
    platZ1: 11.4,
  },

  // Sun direction (high-key afternoon sun coming from high right-rear/left-front?)
  // Positioned so golden rays enter warehouse high windows (-z / -x / top) and cast
  // gentle diagonal shadows across the quay toward the foreground-right water.
  SUN_DIR: [-0.58, 0.70, -0.42],
};

// High-key Japanese anime sunshower palette (sea-glass teal, wet off-white, deep teal shadow, warm gold accents)
export const PALETTE = {
  // Sky & atmosphere
  skyZenith: 0x9cd2df,
  skyMid: 0xcbe8ee,
  skyHorizon: 0xf1f7f5,
  sunColor: 0xfff3d4,
  sunGlow: 0xffe4a1,
  fogColor: 0xdff0f0,

  // Deep teal shadow tint (global toon shadow color bias)
  shadowTeal: 0x2f5f73,
  shadowDeep: 0x1e4356,
  hemiSky: 0xd9f1f5,
  hemiGround: 0x4b7783,

  // Water & underwater
  waterShallow: 0x69c7c3,
  waterMid: 0x3b9fa4,
  waterDeep: 0x216b7d,
  waterEdge: 0x9ee0da,
  waterCutawayTint: 0x3a9ea4,
  seabedSand: 0x9bb3ad,
  seabedGravel: 0x768b8a,
  foamWhite: 0xf7fcfc,

  // Concrete & quay
  concreteTop: 0xdde3e1,
  concreteWet: 0xbbc9cb,
  concreteWall: 0xbac4c2,
  concreteDark: 0x7d8f94,
  tidalHigh: 0x8ea1a3,
  tidalMid: 0x5c7c80,
  tidalLow: 0x3e6261,
  plinthRock: 0x4d5b62,
  plinthTrim: 0x313d44,

  // Accents
  hazardYellow: 0xf0be32,
  hazardBlack: 0x283238,
  ropeOrange: 0xd9613b,
  ropeWet: 0x863621,
  lifebuoyOrange: 0xe8643a,
  rustDark: 0x8b4a33,
  rustLight: 0xb36c45,
  bollardIron: 0x2b333a,
  boatWhite: 0xf4f6f2,
  boatTrimBlue: 0x2e6f93,
  boatTrimTeal: 0x3a8c8b,
  boatDeck: 0xcbd5d2,
  boatHullRed: 0xb84c3e,
  lighthouseRed: 0xd6483b,
  lighthouseWhite: 0xf6f6f0,
  raincoatYellow: 0xf0c238,
  brassGold: 0xe8ba5a,

  // Buildings & foliage
  warehouseWall: 0xe3e7e2,
  warehouseMetal: 0x7d9299,
  warehouseRoof: 0x54707c,
  shutterGrey: 0x9ba9ab,
  waitingWall: 0xebe6d8,
  waitingWood: 0x9e7453,
  waitingRoof: 0x526e73,
  tileRoofDark: 0x4e626f,
  tileRoofWarm: 0x7d584d,
  tileRoofTeal: 0x466d72,
  foliageLight: 0x82b86d,
  foliageMid: 0x589458,
  foliageDeep: 0x35644a,
  woodSkiff: 0x9a7554,
  woodWeathered: 0x7e6d5d,

  // Outlines
  outlineInk: 0x243b49,
  outlineSoft: 0x325060,
};

// Check whether an (x, z) point lies over solid quay/hillside/breakwater deck
export function isLandXZ(x, z) {
  // Foreground wide quay
  if (x >= -22 && x <= WORLD.FORE_MAX_X && z >= WORLD.FORE_MIN_Z && z <= 22) return true;
  // West quay & hillside
  if (x >= -22 && x <= WORLD.WEST_MAX_X && z >= -22 && z <= WORLD.FORE_MIN_Z) return true;
  // Short breakwater
  if (x >= WORLD.BW_MIN_X && x <= WORLD.BW_MAX_X && z >= WORLD.BW_MIN_Z && z <= WORLD.BW_MAX_Z) return true;
  return false;
}

// Compute seabed height for underwater placement (matches terrain mesh)
export function getSeabedY(x, z) {
  // Deeper toward the open East/North-East corner, slightly shallower near quay walls & slipway
  const distFromWest = Math.max(0, x - WORLD.WEST_MAX_X);
  const distFromFore = Math.max(0, WORLD.FORE_MIN_Z - z);
  const shallowWall = Math.exp(-Math.min(distFromWest, distFromFore) * 0.45) * 0.55;
  const openDepth = ((x + 22) / 44) * 0.55 + ((22 - z) / 44) * 0.35;
  const wave = Math.sin(x * 0.31) * Math.cos(z * 0.27) * 0.18 + Math.sin((x + z) * 0.53) * 0.08;
  return Math.max(-3.68, WORLD.SEABED_BASE_Y + shallowWall - openDepth * 0.45 + wave);
}
