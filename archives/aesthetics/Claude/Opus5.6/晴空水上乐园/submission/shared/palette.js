// 全园统一的材质表：生成器用编号写体素，运行时把同一张表做成纹理给着色器查。
// 类型 t：0 漆面 1 亮釉/湿润玻璃钢 2 釉面砖 3 草 4 沙 5 岩石 6 木 7 叶 8 透明 9 自发光 10 金属 11 布 12 铺地 13 玻璃窗 14 实例换色 15 深色星空
export const T = { paint: 0, gloss: 1, tile: 2, grass: 3, sand: 4, rock: 5, wood: 6, leaf: 7, glass: 8, glow: 9, metal: 10, cloth: 11, pave: 12, window: 13, slot: 14, night: 15, lamp: 16 };
const defs = [
  // name, color, type, jitter(每体素明暗差), spec
  ['air', '#000000', 0, 0, 0],
  ['white', '#fffdf6', T.paint, 0.022, 0.25], ['white2', '#eef4f8', T.paint, 0.02, 0.25], ['trim', '#d5e5f0', T.paint, 0.02, 0.2], ['steel', '#f2f8fc', T.metal, 0.015, 0.8], ['steelBlue', '#8fcdf0', T.metal, 0.02, 0.7],
  ['sky', '#2fb2f2', T.paint, 0.03, 0.35], ['sky2', '#1893e0', T.paint, 0.03, 0.35], ['sky3', '#86d6fa', T.paint, 0.025, 0.3], ['sky4', '#c9edfd', T.paint, 0.02, 0.3], ['navy', '#2f6fc0', T.paint, 0.03, 0.3],
  ['lemon', '#ffdc33', T.paint, 0.025, 0.3], ['lemon2', '#fff09a', T.paint, 0.02, 0.3], ['gold', '#ffbf2e', T.paint, 0.03, 0.4],
  ['mint', '#62dfb6', T.paint, 0.03, 0.3], ['mint2', '#b6f3de', T.paint, 0.02, 0.3], ['mint3', '#27c39a', T.paint, 0.03, 0.3],
  ['pink', '#ffa3c4', T.paint, 0.025, 0.3], ['pink2', '#ffd3e3', T.paint, 0.02, 0.3], ['rose', '#ff79a6', T.paint, 0.03, 0.3],
  ['lav', '#b69bf4', T.paint, 0.025, 0.3], ['lav2', '#ddd0fd', T.paint, 0.02, 0.3], ['orange', '#ffa24f', T.paint, 0.025, 0.3], ['coral', '#ff7d72', T.paint, 0.025, 0.3],
  ['ink', '#4a6c96', T.paint, 0.03, 0.2], ['ink2', '#6f90b6', T.paint, 0.03, 0.2],
  // 滑道专用（湿润玻璃钢）
  ['gWhite', '#fbfdff', T.gloss, 0.018, 1], ['gSky', '#1fa9f3', T.gloss, 0.03, 1], ['gSky2', '#0f8ae2', T.gloss, 0.03, 1], ['gSky3', '#7fd4fb', T.gloss, 0.025, 1], ['gLemon', '#ffd829', T.gloss, 0.025, 1], ['gLemon2', '#ffec85', T.gloss, 0.02, 1],
  ['gMint', '#46d9ab', T.gloss, 0.03, 1], ['gMint2', '#a4f0d6', T.gloss, 0.02, 1], ['gPink', '#ff8fb8', T.gloss, 0.025, 1], ['gPink2', '#ffc9de', T.gloss, 0.02, 1], ['gLav', '#a98bf2', T.gloss, 0.03, 1], ['gLav2', '#d7c8fd', T.gloss, 0.02, 1],
  ['gOrange', '#ffa03e', T.gloss, 0.025, 1], ['gCoral', '#ff756b', T.gloss, 0.025, 1], ['gAqua', '#25d3d8', T.gloss, 0.03, 1], ['gAqua2', '#a5f1f2', T.gloss, 0.02, 1],
  ['night', '#3a4690', T.night, 0.05, 0.9], ['nightRing1', '#6ff0ff', T.glow, 0.02, 0.4], ['nightRing2', '#ff9ad2', T.glow, 0.02, 0.4], ['nightRing3', '#ffe66b', T.glow, 0.02, 0.4],
  // 透明
  ['glass', '#c4efff', T.glass, 0.02, 1], ['glassPink', '#ffd3e6', T.glass, 0.02, 1], ['glassLav', '#dccffd', T.glass, 0.02, 1], ['glassLemon', '#fff3ad', T.glass, 0.02, 1], ['glassMint', '#c0f7e6', T.glass, 0.02, 1],
  // 池与地面
  ['poolA', '#a6ecf6', T.tile, 0.035, 0.6], ['poolB', '#bff3fa', T.tile, 0.035, 0.6], ['poolLine', '#2f9fe6', T.tile, 0.03, 0.6], ['poolDeep', '#7fdcf0', T.tile, 0.035, 0.6], ['coping', '#ffffff', T.tile, 0.02, 0.7], ['copingB', '#54bdf3', T.tile, 0.03, 0.7],
  ['tileA', '#fbf6ea', T.pave, 0.028, 0.35], ['tileB', '#f1ead9', T.pave, 0.028, 0.35], ['tileSky', '#a9dff8', T.pave, 0.028, 0.35], ['tileSky2', '#5fc0f2', T.pave, 0.028, 0.35], ['tileLemon', '#ffe88a', T.pave, 0.025, 0.35], ['tilePink', '#ffcfe0', T.pave, 0.025, 0.35], ['tileMint', '#bdf0dc', T.pave, 0.025, 0.35], ['tileW', '#ffffff', T.pave, 0.02, 0.4],
  ['road', '#e6e4e0', T.pave, 0.02, 0.15], ['curb', '#ffffff', T.pave, 0.02, 0.2],
  ['sand', '#fff0d2', T.sand, 0.05, 0.1], ['sandWet', '#ecd5ab', T.sand, 0.045, 0.7], ['sandB', '#fae6c0', T.sand, 0.05, 0.1],
  ['grass', '#8fdc55', T.grass, 0.06, 0.05], ['grass2', '#76d058', T.grass, 0.06, 0.05], ['grass3', '#a9e667', T.grass, 0.06, 0.05], ['soil', '#c79e78', T.sand, 0.06, 0.05],
  ['rock', '#dccfbf', T.rock, 0.055, 0.15], ['rock2', '#cbbdac', T.rock, 0.055, 0.15], ['rock3', '#ece2d3', T.rock, 0.05, 0.15], ['rockWet', '#ab9f95', T.rock, 0.05, 0.9], ['moss', '#9cc870', T.rock, 0.06, 0.1],
  ['wood', '#eac595', T.wood, 0.05, 0.12], ['wood2', '#dcb07c', T.wood, 0.05, 0.12], ['wood3', '#f5dcb4', T.wood, 0.04, 0.12], ['woodD', '#c2925f', T.wood, 0.05, 0.1],
  // 植物
  ['leafA', '#52bd4e', T.leaf, 0.07, 0.15], ['leafB', '#35a659', T.leaf, 0.07, 0.15], ['leafC', '#8bd24b', T.leaf, 0.07, 0.15], ['leafD', '#258f6c', T.leaf, 0.07, 0.15], ['palmA', '#5dbf47', T.leaf, 0.07, 0.25], ['palmB', '#3fa852', T.leaf, 0.07, 0.25], ['palmC', '#98d64e', T.leaf, 0.06, 0.25], ['palmD', '#2a986a', T.leaf, 0.07, 0.2],
  ['trunk', '#cfa67a', T.wood, 0.06, 0.05], ['trunk2', '#b88d62', T.wood, 0.06, 0.05], ['coco', '#b57c4a', T.wood, 0.05, 0.2],
  ['fPink', '#ff8fbd', T.leaf, 0.05, 0.1], ['fLemon', '#ffe04a', T.leaf, 0.05, 0.1], ['fWhite', '#ffffff', T.leaf, 0.04, 0.1], ['fLav', '#bd9ff7', T.leaf, 0.05, 0.1], ['fCoral', '#ff8478', T.leaf, 0.05, 0.1], ['fSky', '#7cd0fb', T.leaf, 0.05, 0.1],
  // 建筑
  ['window', '#7cc6ef', T.window, 0.03, 1], ['windowL', '#aee2fa', T.window, 0.03, 1], ['windowD', '#5aa7d8', T.window, 0.03, 1], ['roofSky', '#36b3f0', T.paint, 0.035, 0.45], ['roofSky2', '#57c4f6', T.paint, 0.035, 0.45], ['cloth', '#ffffff', T.cloth, 0.02, 0.05], ['clothSky', '#46bbf5', T.cloth, 0.025, 0.05], ['clothLemon', '#ffdf45', T.cloth, 0.025, 0.05], ['clothMint', '#74e3bf', T.cloth, 0.025, 0.05], ['clothPink', '#ffacca', T.cloth, 0.025, 0.05], ['clothLav', '#bfa6f6', T.cloth, 0.025, 0.05],
  ['dark', '#5b7fa8', T.paint, 0.03, 0.2], ['screen', '#2c5fa8', T.window, 0.02, 0.8], ['lampW', '#fffbe0', T.glow, 0.01, 0.2], ['lampY', '#ffe875', T.glow, 0.01, 0.2], ['lampC', '#8ff2ff', T.glow, 0.02, 0.2], ['lampP', '#ff9fd6', T.glow, 0.02, 0.2], ['lampG', '#9dffc8', T.glow, 0.02, 0.2], ['lampV', '#c9adff', T.glow, 0.02, 0.2],
  ['bun', '#f2b566', T.paint, 0.04, 0.2], ['bunL', '#ffd596', T.paint, 0.04, 0.2], ['patty', '#a9694a', T.paint, 0.05, 0.1], ['tomato', '#ff6f61', T.paint, 0.03, 0.3], ['lettuce', '#92e05c', T.paint, 0.05, 0.1], ['cheese', '#ffcf3d', T.paint, 0.03, 0.2], ['cone', '#eebb78', T.paint, 0.05, 0.1], ['cream', '#fff7e6', T.paint, 0.02, 0.3], ['choco', '#a87455', T.paint, 0.03, 0.4], ['ice', '#d8f5ff', T.gloss, 0.03, 0.9], ['skin1', '#ffe9c4', T.paint, 0.03, 0.2],
  ['rubber', '#5f7fa6', T.paint, 0.03, 0.15], ['belt', '#7f9dbd', T.paint, 0.05, 0.15],
  // 远处城市与山脊
  ['cityA', '#f4f9fd', T.window, 0.02, 0.4], ['cityB', '#dcebf6', T.window, 0.02, 0.4], ['cityC', '#c3dcee', T.window, 0.02, 0.4], ['hillA', '#86d064', T.leaf, 0.05, 0.0], ['hillB', '#69c066', T.leaf, 0.05, 0.0], ['hillC', '#54b072', T.leaf, 0.05, 0.0],
  // 实例换色槽
  ['slotA', '#ff00ff', T.slot, 0.025, 1], ['slotB', '#00ff00', T.slot, 0.025, 1], ['slotC', '#0000ff', T.slot, 0.02, 1], ['slotAcloth', '#ff00ff', T.slot, 0.025, 0.05], ['slotBcloth', '#00ff00', T.slot, 0.025, 0.05], ['slotLamp', '#ffffff', T.lamp, 0.01, 0.4],
  // 水晶隧道的岩壁
  ['caveA', '#c9c6f4', T.rock, 0.05, 0.35], ['caveB', '#b3bdf0', T.rock, 0.05, 0.35], ['caveC', '#d9d3f8', T.rock, 0.045, 0.35], ['caveWet', '#9fb0e6', T.rock, 0.045, 0.9],
];
export const MATS = defs.map(([name, color, t, jitter, spec], id) => ({ id, name, color, t, jitter, spec }));
export const M = Object.fromEntries(MATS.map(m => [m.name, m.id]));
export const ISGLASS = new Uint8Array(65536), ISTHIN = new Uint8Array(65536);
for (const m of MATS) if (m.t === T.glass) ISGLASS[m.id] = 1;
// 实例换色用的统一调色板（泳圈、伞、旗、凉亭屋顶按此有规律地交替）
export const ACCENTS = ['#2fb2f2', '#ffdc33', '#62dfb6', '#ffa3c4', '#b69bf4', '#ffffff', '#ffa24f', '#ff7d72'];
export const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
