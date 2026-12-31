// 展示机构的齿数、组合和速比，不依赖 three。四组行星齿轮串联，每组一只制动器、一只离合器。
// 每组的状态：0 是制动器压紧，外圈停住，减速；1 是离合器压紧，整组一起转。齿数和组合只作示意，不是题目的参考设计。
export const RING = 72;
export const TEETH = [24, 30, 36, 42, 48]; // 太阳轮可选的齿数，都能和 72 齿的外圈装得上
export const SETS = [42, 36, 30, 48];

/** 输入转多少圈，输出转一圈 */
export const ratio = (sets, modes) => sets.reduce((v, S, k) => v * (modes[k] ? 1 : 1 + RING / S), 1);
const all = Array.from({ length: 16 }, (_, i) => [(i >> 3) & 1, (i >> 2) & 1, (i >> 1) & 1, i & 1]).sort((a, b) => ratio(SETS, b) - ratio(SETS, a));
/** 十六种组合里用十二种，从低挡到高挡 */
export const GEARS = all.filter((_, i) => ![2, 5, 9, 12].includes(i));
export const START = 4;
/** 速比画成柱高，0 到 1。相差几十倍，按倍数取 */
export const height = (r) => 0.1 + (0.9 * Math.log(r)) / Math.log(130);
