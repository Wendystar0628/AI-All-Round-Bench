// 十道题各自的场景：题目页「本题排名」以上的整块画面。每题一个目录：view.js 写 HTML，live.js 接交互，style.css 写样式，其中 .below 的三个颜色（--tint、--tint-2、--rim）给下方的排名和材料用。
import robot from './robot/view.js';
import nphard from './nphard/view.js';
import planning from './planning/view.js';
import spatial from './spatial/view.js';
import mechanical from './mechanical/view.js';
import electronics from './electronics/view.js';
import systems from './systems/view.js';
import game from './game/view.js';
import arena from './arena/view.js';
import math from './math/view.js';

export const scenes = { robot, nphard, planning, spatial, mechanical, electronics, systems, game, arena, math };
