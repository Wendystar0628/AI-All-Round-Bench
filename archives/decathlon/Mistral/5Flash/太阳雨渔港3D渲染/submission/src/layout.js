// Shared layout constants for the whole diorama. Units ~ meters.
// Base: x,z in [-24, 24]. Water level y = 0. Quay top y = 1.5.

export const L = {
  baseHalf: 24,
  waterY: 0,
  quayY: 1.5,
  seabedY: -5,
  baseBottom: -6,

  // south quay (foreground apron): x[-24,24], z[6,24]
  southQuayZ: 6,
  // east quay (the pier leg): x[13,24], z[-18,6]
  eastQuayX: 13,
  eastQuayNorthZ: -18,

  // breakwater: x[-4,13], z[-18.5,-16], top y=1.8
  bwX0: -4, bwX1: 13, bwZ0: -18.5, bwZ1: -16, bwTop: 1.8,
  lighthouse: { x: -3.2, z: -17.25 },

  // hill (NE corner): x[13,24], z[-24,-18]
  hillX0: 13, hillX1: 24, hillZ0: -24, hillZ1: -18,

  // distant breakwater (NW, fog-faded): x[-24,-10], z[-22.5,-21.5]
  dbwX0: -24, dbwX1: -10, dbwZ0: -22.5, dbwZ1: -21.5, dbwTop: 0.8,

  // slipway on south quay north edge
  slipX0: -11, slipX1: -5,
  // steps + boarding platform
  stepX0: 3, stepX1: 6.5,
  platformY: 0.55,

  // water basin rectangle (surface + seabed): x[-24,13], z[-24,6]
  basinX0: -24, basinX1: 13, basinZ0: -24, basinZ1: 6,

  // berths along east quay west face (x = 13)
  berthZ: [2.2, -2.6, -7.4, -12.2],
  berthX: 13,

  // key prop anchors
  lampPosts: [ { x: 10, z: 7.5 }, { x: -14, z: 7.5 }, { x: 13.7, z: -9 } ],
  warehouse: { x0: -19, x1: -10, z0: 15, z1: 23, h: 5.5 },
  waitingRoom: { x0: -3, x1: 3.5, z0: 16, z1: 22, h: 4.2 },
  vending: { x: 5.6, z: 17.2 },
  signboard: { x: 8.2, z: 7.2 },
  sampan: { x: -8, z: 5.4 },
  umbrella: { x: 7.0, z: 6.6 },
  cases: [ { x: 1.2, z: 8.2 }, { x: 2.5, z: 8.4 } ],
  puddles: [ { x: 9.2, z: 9.4, r: 1.5 }, { x: -3.2, z: 10.2, r: 1.2 }, { x: 4.6, z: 8.6, r: 0.9 }, { x: -14.5, z: 12.5, r: 1.1 } ]
};
