// materials.js — one shared palette for the whole fleet (hull / deep / glow), interiors and rock.
// id: [baseColor r,g,b (0-1), emissiveStrength, emissive r,g,b, specular, shininess, indoorFlag]

export const M = {
  EMPTY: 0,
  // --- exterior hull family (cool steel blue) ---
  HULL_L: 1,   // main light plating
  HULL_M: 2,   // secondary plating
  HULL_D: 3,   // dark panels
  DEEP: 4,     // trenches / inner cavities (near black blue)
  METAL: 5,    // bright metal edges, nozzle rims
  GLOW_A: 6,   // amber emissive (engines, seams, charge)
  GLOW_AH: 7,  // hot amber-white (muzzle, cores)
  GLOW_C: 8,   // cyan emissive (running lights, emitters)
  GLASS: 9,    // dark window glass
  HULL_W: 10,  // warm light gray accent plating
  // --- interior family ---
  IN_WALL: 11,
  IN_DARK: 12,
  IN_FLOOR: 13,
  IN_GLOW_W: 14, // warm white strips
  IN_GLOW_A: 15, // amber energy
  IN_GLOW_C: 16, // cyan displays
  IN_METAL: 17,
  // --- rock ---
  ROCK_L: 18,
  ROCK_M: 19,
  ROCK_D: 20,
  ROCK_HOT: 21, // hot crack faces
  // --- entities ---
  CRAFT_L: 22,  // small craft light hull
  CRAFT_D: 23,  // small craft dark
  MISSILE: 24,  // missile body
  HOLO: 25,     // hologram emissive
  SHIELD_EM: 26,// shield emitter nodes on hull
  CORE_GLOW: 27,// reactor core hot inner glow
  SCREEN: 28,   // dim cyan display surface
  RING_BODY: 29,// reactor ring body (self-lit dark energy metal)
};

// [r,g,b, emisStrength, er,eg,eb, spec, shininess, indoor]
export const MATERIALS = [];
function def(id, r, g, b, es, er, eg, eb, spec, shin, indoor) {
  MATERIALS[id] = [r, g, b, es, er, eg, eb, spec, shin, indoor ? 1 : 0];
}

def(M.HULL_L, 0.27, 0.32, 0.42, 0.0, 0, 0, 0, 0.35, 24, 0);
def(M.HULL_M, 0.20, 0.25, 0.33, 0.0, 0, 0, 0, 0.30, 20, 0);
def(M.HULL_D, 0.13, 0.16, 0.22, 0.0, 0, 0, 0, 0.25, 16, 0);
def(M.DEEP, 0.05, 0.065, 0.09, 0.12, 0.08, 0.14, 0.26, 0.10, 8, 0);
def(M.METAL, 0.45, 0.50, 0.60, 0.0, 0, 0, 0, 0.90, 64, 0);
def(M.GLOW_A, 0.30, 0.18, 0.08, 2.2, 1.0, 0.52, 0.18, 0.2, 12, 0);
def(M.GLOW_AH, 0.5, 0.36, 0.2, 3.5, 1.0, 0.78, 0.48, 0.2, 12, 0);
def(M.GLOW_C, 0.16, 0.38, 0.48, 2.0, 0.40, 0.85, 1.0, 0.2, 12, 0);
def(M.GLASS, 0.03, 0.06, 0.10, 0.25, 0.10, 0.28, 0.42, 1.0, 90, 0);
def(M.HULL_W, 0.45, 0.45, 0.43, 0.0, 0, 0, 0, 0.35, 24, 0);
def(M.IN_WALL, 0.20, 0.23, 0.29, 0.0, 0, 0, 0, 0.25, 18, 1);
def(M.IN_DARK, 0.07, 0.085, 0.12, 0.0, 0, 0, 0, 0.15, 10, 1);
def(M.IN_FLOOR, 0.18, 0.21, 0.26, 0.0, 0, 0, 0, 0.30, 22, 1);
def(M.IN_GLOW_W, 0.5, 0.48, 0.42, 0.7, 1.0, 0.93, 0.80, 0.2, 12, 1);
def(M.IN_GLOW_A, 0.4, 0.26, 0.12, 1.8, 1.0, 0.55, 0.20, 0.2, 12, 1);
def(M.IN_GLOW_C, 0.2, 0.4, 0.5, 1.4, 0.50, 0.88, 1.0, 0.2, 12, 1);
def(M.IN_METAL, 0.40, 0.45, 0.54, 0.0, 0, 0, 0, 0.80, 48, 1);
def(M.CORE_GLOW, 0.55, 0.38, 0.20, 2.2, 1.0, 0.55, 0.18, 0.2, 12, 1);
def(M.SCREEN, 0.04, 0.10, 0.15, 0.8, 0.35, 0.75, 0.95, 0.3, 20, 1);
def(M.RING_BODY, 0.06, 0.07, 0.09, 0.5, 1.0, 0.40, 0.12, 0.4, 24, 1);
def(M.ROCK_L, 0.26, 0.25, 0.24, 0.0, 0, 0, 0, 0.12, 8, 0);
def(M.ROCK_M, 0.17, 0.165, 0.16, 0.0, 0, 0, 0, 0.10, 6, 0);
def(M.ROCK_D, 0.085, 0.082, 0.08, 0.0, 0, 0, 0, 0.08, 6, 0);
def(M.ROCK_HOT, 0.5, 0.25, 0.1, 2.5, 1.0, 0.42, 0.12, 0.1, 6, 0);
def(M.CRAFT_L, 0.46, 0.52, 0.62, 0.0, 0, 0, 0, 0.40, 28, 0);
def(M.CRAFT_D, 0.18, 0.22, 0.29, 0.0, 0, 0, 0, 0.25, 16, 0);
def(M.MISSILE, 0.52, 0.56, 0.64, 0.0, 0, 0, 0, 0.50, 32, 0);
def(M.HOLO, 0.2, 0.5, 0.6, 2.4, 0.40, 0.85, 1.0, 0.1, 8, 1);
def(M.SHIELD_EM, 0.25, 0.5, 0.6, 1.4, 0.45, 0.85, 1.0, 0.3, 16, 0);

export const MAT_COUNT = 32;

// flags for mesher: bit0 indoor, bit1 no-pattern
export function matFlags(mat) {
  const m = MATERIALS[mat];
  if (!m) return 0;
  return m[9] ? 1 : 0;
}

// pack material table into uniform arrays
export function materialUniforms() {
  const color = new Float32Array(MAT_COUNT * 4);   // rgb + emisStrength
  const emis = new Float32Array(MAT_COUNT * 4);    // emissive rgb + specular
  const params = new Float32Array(MAT_COUNT * 4);  // shininess, indoor, 0, 0
  for (let i = 0; i < MAT_COUNT; i++) {
    const m = MATERIALS[i] || [0.5, 0.5, 0.5, 0, 0, 0, 0, 0.2, 12, 0];
    color[i * 4] = m[0]; color[i * 4 + 1] = m[1]; color[i * 4 + 2] = m[2]; color[i * 4 + 3] = m[3];
    emis[i * 4] = m[4]; emis[i * 4 + 1] = m[5]; emis[i * 4 + 2] = m[6]; emis[i * 4 + 3] = m[7];
    params[i * 4] = m[8]; params[i * 4 + 1] = m[9]; params[i * 4 + 2] = 0; params[i * 4 + 3] = 0;
  }
  return { color, emis, params };
}
