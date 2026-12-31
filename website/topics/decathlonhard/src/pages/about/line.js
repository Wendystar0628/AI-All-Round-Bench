// 时间线的尺寸，画图（draw.js）和走动（main.js）共用。尺上的长度单位：三段首尾相接，合起来是整个限时
export const SPAN = [244, 440, 190];
export const ALL = SPAN.reduce((a, b) => a + b);
export const START = 56; // 第一段的 0 分钟在图里的横坐标
export const STOP = 604; // 提前停下的位置
