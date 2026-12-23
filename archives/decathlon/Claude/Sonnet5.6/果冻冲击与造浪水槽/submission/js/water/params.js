// Geometry of the wave tank and simulation resolution, shared by JS and WGSL.
// Simulation coordinates start at the inner lower-left-back corner of the tank.

export const H = 0.016;                 // grid spacing (m)
export const NX = 150, NY = 44, NZ = 38;
export const TANK = { length: NX * H, height: NY * H, width: NZ * H };
export const WATER_DEPTH = 0.272;
export const DT = 1 / 180;
export const OFFSET = [-TANK.length / 2, 0, -TANK.width / 2]; // sim -> world

export const PADDLE = { rest: 0.17, maxStroke: 0.105 };

// sloping reef toward the far wall, plus two boulders the waves must go around
export const REEF = { x0: 1.36, x1: 1.98, height: 0.168 };
export const ROCKS = [
  { x: 1.3, z: 0.16, rx: 0.1, rz: 0.085, h: 0.21 },
  { x: 1.56, z: 0.47, rx: 0.075, rz: 0.075, h: 0.19 },
];

export const BALL_RADIUS = 0.045;
export const MAX_BALLS = 32;

export const GROUPS = [
  { label: '轻球', density: 0.25, color: [1.0, 0.66, 0.02], css: '#ffc61a' },
  { label: '半浮球', density: 0.68, color: [1.0, 0.17, 0.02], css: '#ff6a2a' },
  { label: '中性球', density: 1.0, color: [0.86, 0.02, 0.36], css: '#ee2f98' },
  { label: '重球', density: 2.6, color: [0.82, 0.82, 0.86], css: '#e9e9f0' },
];
export const PER_GROUP = 6;

export function terrainHeight(x, z) {
  let h = Math.max(0, Math.min(1, (x - REEF.x0) / (REEF.x1 - REEF.x0))) * REEF.height;
  for (const r of ROCKS) {
    const q = 1 - ((x - r.x) / r.rx) ** 2 - ((z - r.z) / r.rz) ** 2;
    if (q > 0) h = Math.max(h, Math.sqrt(q) * r.h);
  }
  return h;
}

export const WGSL_CONSTS = /* wgsl */ `
const H: f32 = ${H};
const NX: i32 = ${NX};
const NY: i32 = ${NY};
const NZ: i32 = ${NZ};
const TANK: vec3f = vec3f(${TANK.length}, ${TANK.height}, ${TANK.width});
const BALL_R: f32 = ${BALL_RADIUS};
const MAX_BALLS: u32 = ${MAX_BALLS}u;

fn terrain(x: f32, z: f32) -> f32 {
  var h = clamp((x - ${REEF.x0}) / ${(REEF.x1 - REEF.x0).toFixed(4)}, 0.0, 1.0) * ${REEF.height};
${ROCKS.map((r) => `  {
    let q = 1.0 - pow((x - ${r.x}) / ${r.rx}, 2.0) - pow((z - ${r.z}) / ${r.rz}, 2.0);
    if (q > 0.0) { h = max(h, sqrt(q) * ${r.h}); }
  }`).join('\n')}
  return h;
}

fn terrainNormal(x: f32, z: f32) -> vec3f {
  let e = 0.006;
  return normalize(vec3f(terrain(x - e, z) - terrain(x + e, z), 2.0 * e, terrain(x, z - e) - terrain(x, z + e)));
}
`;
