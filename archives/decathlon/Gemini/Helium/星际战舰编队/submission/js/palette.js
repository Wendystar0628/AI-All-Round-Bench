(function (root) {
  'use strict';

  const App = (root.StarshipApp = root.StarshipApp || {});

  /**
   * Unified Fleet Palette — Aurelia-Cleft (曜骨·裂穹)
   * Every voxel in the entire universe uses one of these exact material IDs (1..47).
   * ID 0 = empty space.
   *
   * Properties per material:
   *   rgb: linear-ish sRGB color [0..1]
   *   rough: roughness [0..1]
   *   metal: metalness [0..1]
   *   emis: [r, g, b, intensity] (base emissive radiance before animated channel boost)
   *   chan: 0 = static, 1 = amber weapon/reactor conduit, 2 = cyan thruster/engine core,
   *         3 = bridge/console/holo guide, 4 = missile/bay accent pulse, 5 = rock fracture glow
   *   alpha: < 1 for transparent voxel glass/energy blocks
   */
  const MAT = {
    EMPTY: 0,
    // Primary Ivory-Slate Ceramic Hull Armor (broad soft specular)
    ARMOR_MAIN: 1,
    ARMOR_LIGHT: 2,
    ARMOR_MID: 3,
    ARMOR_WARM: 4,
    ARMOR_PANEL_DARK: 5,

    // Secondary Deep Structural Ribs & Obsidian Chassis (absorbs light)
    OBS_DARK: 6,
    OBS_DEEP: 7,
    OBS_RIB: 8,
    SLATE_TECH: 9,
    SLATE_FLOOR: 10,

    // Metallic Bronze / Gunmetal Accents (sharp specular edge highlights)
    BRONZE: 11,
    BRONZE_DARK: 12,
    STEEL_TRIM: 13,
    TITANIUM_BRIGHT: 14,
    COPPER_COIL: 15,

    // Accent Painted Stripe Bands (fleet insignia discipline)
    BAND_GOLD: 16,
    BAND_TEAL: 17,
    BAND_VERMILION: 18, // subtle warning lips around bays/muzzles

    // Transparent Voxel Materials (glass viewports, canopy, crystal shields)
    GLASS_BLUE: 19,
    GLASS_AMBER: 20,

    // Emissive Voxel Channels (retain voxel grid geometry!)
    EMIS_AMBER_CORE: 21,     // chan 1: blazing solar amber core (reactor, beam rail, energy slug)
    EMIS_AMBER_SOFT: 22,     // chan 1: warm recessed seam/strip lights
    EMIS_AMBER_WHITE: 23,    // chan 1: incandescent white-gold throat
    EMIS_CYAN_CORE: 24,      // chan 2: thruster inner core / pulse cell
    EMIS_CYAN_SOFT: 25,      // chan 2: thruster liner / hull ion line
    EMIS_CYAN_WHITE: 26,     // chan 2: brightest thruster core
    EMIS_CONSOLE_CYAN: 27,   // chan 3: bridge/console displays
    EMIS_CONSOLE_AMBER: 28,  // chan 3: amber tactical readouts
    EMIS_GUIDE_STRIP: 29,    // chan 4: hangar landing strips & bay beacons
    EMIS_WHITE_WARM: 30,     // chan 0: architectural ceiling/deck soft wash
    EMIS_RED_BEACON: 31,     // chan 4: subtle warning strobes

    // Asteroids & Fractured Interior Rock Strata
    ROCK_DARK: 32,
    ROCK_MID: 33,
    ROCK_LIGHT: 34,
    ROCK_DUST: 35,
    ROCK_ORE: 36,            // metallic bronze-iron vein catching sunlight
    ROCK_SCAR_DARK: 37,      // exposed deep interior fracture rock
    ROCK_SCAR_GLOW: 38,      // chan 5: glowing fracture crust (lights up on hit!)
    ROCK_ICE: 39,            // pale crystalline glint pocket

    // Missile & Ordnance Voxels
    MSL_BODY: 40,
    MSL_FIN: 41,
    MSL_NOSE: 42,
    MSL_THRUST: 43,

    // Interior Architectural Variations
    DECK_GRATE: 44,
    WALL_PANEL: 45,
    CORE_CRYSTAL: 46,        // translucent glowing amber voxel crystal in atrium/corridor
    HOLO_VOXEL: 47           // translucent cyan holographic voxel accent
  };

  const PALETTE_COUNT = 64; // padded power-of-2 texture width for shader lookup
  const defs = new Array(PALETTE_COUNT).fill(null);

  function def(id, rgb, rough, metal, emis, chan, alpha) {
    defs[id] = {
      id,
      rgb: rgb || [0.5, 0.5, 0.5],
      rough: rough === undefined ? 0.5 : rough,
      metal: metal === undefined ? 0.0 : metal,
      emis: emis || [0, 0, 0, 0],
      chan: chan || 0,
      alpha: alpha === undefined ? 1.0 : alpha
    };
  }

  // Primary Ceramic Armor (warm-neutral pale ivory-slate, crisp contrast against space!)
  def(MAT.ARMOR_MAIN,       [0.77, 0.80, 0.84], 0.42, 0.14);
  def(MAT.ARMOR_LIGHT,      [0.88, 0.89, 0.91], 0.36, 0.12);
  def(MAT.ARMOR_MID,        [0.64, 0.68, 0.74], 0.46, 0.18);
  def(MAT.ARMOR_WARM,       [0.81, 0.78, 0.74], 0.40, 0.12);
  def(MAT.ARMOR_PANEL_DARK, [0.47, 0.51, 0.58], 0.48, 0.24);

  // Secondary Deep Obsidian & Graphite Ribs (light-absorbing contrast troughs)
  def(MAT.OBS_DARK,         [0.14, 0.17, 0.22], 0.68, 0.22);
  def(MAT.OBS_DEEP,         [0.08, 0.10, 0.14], 0.78, 0.14);
  def(MAT.OBS_RIB,          [0.21, 0.25, 0.32], 0.60, 0.30);
  def(MAT.SLATE_TECH,       [0.29, 0.34, 0.41], 0.52, 0.36);
  def(MAT.SLATE_FLOOR,      [0.18, 0.21, 0.27], 0.44, 0.26);

  // Brushed Bronze / Gunmetal Accents (sharp edge specular glints)
  def(MAT.BRONZE,           [0.62, 0.47, 0.33], 0.26, 0.86);
  def(MAT.BRONZE_DARK,      [0.37, 0.28, 0.21], 0.32, 0.80);
  def(MAT.STEEL_TRIM,       [0.58, 0.63, 0.70], 0.22, 0.88);
  def(MAT.TITANIUM_BRIGHT,  [0.80, 0.83, 0.87], 0.18, 0.92);
  def(MAT.COPPER_COIL,      [0.74, 0.44, 0.24], 0.24, 0.88);

  // Painted Fleet Insignia Stripes
  def(MAT.BAND_GOLD,        [0.82, 0.59, 0.22], 0.36, 0.42);
  def(MAT.BAND_TEAL,        [0.20, 0.48, 0.58], 0.40, 0.28);
  def(MAT.BAND_VERMILION,   [0.72, 0.28, 0.18], 0.46, 0.16);

  // Transparent Voxels
  def(MAT.GLASS_BLUE,       [0.28, 0.58, 0.76], 0.12, 0.15, [0.15, 0.45, 0.65, 0.30], 0, 0.38);
  def(MAT.GLASS_AMBER,      [0.78, 0.56, 0.26], 0.14, 0.18, [0.75, 0.48, 0.18, 0.45], 1, 0.46);

  // Emissive Channels (HDR radiance values!)
  def(MAT.EMIS_AMBER_CORE,    [1.00, 0.78, 0.36], 0.20, 0.0, [1.00, 0.68, 0.20, 3.60], 1);
  def(MAT.EMIS_AMBER_SOFT,    [0.98, 0.66, 0.26], 0.30, 0.0, [1.00, 0.58, 0.16, 1.85], 1);
  def(MAT.EMIS_AMBER_WHITE,   [1.00, 0.94, 0.78], 0.12, 0.0, [1.00, 0.88, 0.62, 5.20], 1);
  def(MAT.EMIS_CYAN_CORE,     [0.42, 0.90, 1.00], 0.18, 0.0, [0.24, 0.84, 1.00, 3.80], 2);
  def(MAT.EMIS_CYAN_SOFT,     [0.26, 0.76, 0.96], 0.28, 0.0, [0.18, 0.68, 0.96, 1.75], 2);
  def(MAT.EMIS_CYAN_WHITE,    [0.86, 0.97, 1.00], 0.10, 0.0, [0.70, 0.95, 1.00, 5.50], 2);
  def(MAT.EMIS_CONSOLE_CYAN,  [0.36, 0.88, 0.98], 0.20, 0.0, [0.22, 0.78, 0.95, 2.35], 3);
  def(MAT.EMIS_CONSOLE_AMBER, [1.00, 0.72, 0.28], 0.20, 0.0, [0.98, 0.60, 0.16, 2.25], 3);
  def(MAT.EMIS_GUIDE_STRIP,   [1.00, 0.76, 0.38], 0.28, 0.0, [1.00, 0.66, 0.22, 2.40], 4);
  def(MAT.EMIS_WHITE_WARM,    [0.95, 0.93, 0.88], 0.30, 0.0, [0.95, 0.91, 0.82, 1.45], 0);
  def(MAT.EMIS_RED_BEACON,    [1.00, 0.32, 0.18], 0.25, 0.0, [1.00, 0.24, 0.12, 2.80], 4);

  // Asteroid Rocks (rich warm-cool ochre-slate mineral contrast)
  def(MAT.ROCK_DARK,        [0.19, 0.18, 0.19], 0.92, 0.05);
  def(MAT.ROCK_MID,         [0.34, 0.31, 0.28], 0.88, 0.06);
  def(MAT.ROCK_LIGHT,       [0.49, 0.44, 0.39], 0.84, 0.08);
  def(MAT.ROCK_DUST,        [0.57, 0.50, 0.43], 0.94, 0.03);
  def(MAT.ROCK_ORE,         [0.48, 0.37, 0.28], 0.38, 0.62);
  def(MAT.ROCK_SCAR_DARK,   [0.15, 0.14, 0.15], 0.95, 0.04);
  def(MAT.ROCK_SCAR_GLOW,   [0.36, 0.28, 0.23], 0.75, 0.08, [1.00, 0.48, 0.14, 0.0], 5);
  def(MAT.ROCK_ICE,         [0.64, 0.72, 0.78], 0.26, 0.12);

  // Missiles & Ordnance
  def(MAT.MSL_BODY,         [0.24, 0.28, 0.34], 0.36, 0.55);
  def(MAT.MSL_FIN,          [0.82, 0.84, 0.88], 0.34, 0.30);
  def(MAT.MSL_NOSE,         [0.98, 0.56, 0.20], 0.26, 0.35, [1.00, 0.48, 0.12, 1.40], 4);
  def(MAT.MSL_THRUST,       [1.00, 0.78, 0.38], 0.20, 0.0, [1.00, 0.66, 0.22, 3.20], 2);

  // Interior Architectural Variations
  def(MAT.DECK_GRATE,       [0.24, 0.28, 0.34], 0.36, 0.64);
  def(MAT.WALL_PANEL,       [0.68, 0.72, 0.78], 0.46, 0.18);
  def(MAT.CORE_CRYSTAL,     [1.00, 0.76, 0.34], 0.16, 0.08, [1.00, 0.64, 0.18, 2.90], 1, 0.76);
  def(MAT.HOLO_VOXEL,       [0.30, 0.88, 1.00], 0.15, 0.0, [0.22, 0.84, 1.00, 2.10], 3, 0.62);

  function isTransparent(id) {
    const d = defs[id];
    return !!(d && d.alpha < 0.999);
  }

  function isSolidOpaque(id) {
    if (id === 0) return false;
    const d = defs[id];
    return !!(d && d.alpha >= 0.999);
  }

  // Pack palette into two 64x1 RGBA16F/Float32 (or RGBA32F fallback/Uint8) textures:
  // Row 0: albedo.rgb, roughness
  // Row 1: emis.rgb * emis.intensity, metalness
  // Row 2: alpha, chan/10.0, 0, 1
  function createPaletteTexture(gl) {
    const w = PALETTE_COUNT;
    const h = 3;
    const data = new Float32Array(w * h * 4);
    for (let i = 0; i < w; i++) {
      const d = defs[i] || { rgb: [0, 0, 0], rough: 0.5, metal: 0, emis: [0, 0, 0, 0], chan: 0, alpha: 1 };
      // Row 0: rgb, rough
      let idx = i * 4;
      data[idx + 0] = d.rgb[0];
      data[idx + 1] = d.rgb[1];
      data[idx + 2] = d.rgb[2];
      data[idx + 3] = d.rough;
      // Row 1: emis RGB * intensity, metal
      idx = (w + i) * 4;
      const ei = d.emis[3] || 0;
      data[idx + 0] = d.emis[0] * ei;
      data[idx + 1] = d.emis[1] * ei;
      data[idx + 2] = d.emis[2] * ei;
      data[idx + 3] = d.metal;
      // Row 2: alpha, chan, emissive-base-mask, 1
      idx = (w * 2 + i) * 4;
      data[idx + 0] = d.alpha;
      data[idx + 1] = d.chan;
      data[idx + 2] = ei > 0.01 ? 1.0 : 0.0;
      data[idx + 3] = 1.0;
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  App.Palette = {
    MAT, defs, PALETTE_COUNT, isTransparent, isSolidOpaque, createPaletteTexture
  };
})(window);
