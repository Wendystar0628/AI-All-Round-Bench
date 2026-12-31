// 本题排名的列和排序，page.js 和 main.js 共用
export const FIRST = 10; // 收起时显示几行
export const START = { key: 'score', dir: 'desc' };
/** 可排序的列：取值和第一次点击的方向 */
export const COLUMNS = [
  { key: 'score', dir: 'desc', value: (r) => r.score },
  { key: 'minutes', dir: 'asc', value: (r) => r.minutes },
  { key: 'cost', dir: 'asc', value: (r) => r.api_cny },
  { key: 'tokens', dir: 'desc', value: (r) => r.tokens },
];
