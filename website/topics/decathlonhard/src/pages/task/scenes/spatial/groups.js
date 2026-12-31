// 60 张图片的分组，照题面的说明：独立画面、连续动作、并列对照。[名字, 起, 止]，从 0 数
export const GROUPS = [['wide', 0, 2], ['close', 3, 29], ['motion', 30, 50], ['trial', 51, 59]];
export const FIRST = 2;
export const name = (i) => `M${String(i + 1).padStart(3, '0')}`;
export const groupOf = (i) => GROUPS.find(([, a, b]) => i >= a && i <= b)[0];
/** 连续动作和对照都是三张一组，返回这一组的三个序号；单张的返回 null */
export const triple = (i) => (i < 30 ? null : [0, 1, 2].map((k) => i - (i % 3) + k));
