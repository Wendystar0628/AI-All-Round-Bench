// 九章的文案与长度（单位：屏）。每章只有一个字的题目和一两句话。
export const CHAPTERS = [
  { id: 'xin', ch: '芯', name: '芯', len: 1.4, title: '严丝合缝', lines: ['NVIDIA B200，两片硅拼成一颗 GPU。'], hint: '拖动芯片，或拖动中缝' },
  { id: 'pou', ch: '剖', name: '剖', len: 2.8, title: '剖', lines: ['掀开它，一层压着一层，', '金线还连着上下。'], hint: '上下拖动圆环，拆开与装回' },
  { id: 'feng', ch: '缝', name: '缝', len: 2.2, title: '缝', lines: ['两颗晶粒，只隔一道缝。', '光时时刻刻跨过去，它们便是一颗。'], hint: '横向拖动，把两颗晶粒掰开' },
  { id: 'cheng', ch: '城', name: '城', len: 3.4, title: '城', lines: ['数据沿着走线进城，', '走到哪里，哪里亮灯。'], hint: '移动光标，点亮街区' },
  { id: 'zhong', ch: '众', name: '众', len: 2.6, title: '众', lines: ['一件事切成两万份，', '两万个单元同时翻面。'], hint: '光标经过，单元跟着翻' },
  { id: 'si', ch: '丝', name: '丝', len: 3.4, title: '丝', lines: ['行作经，列作纬，', '交点上都在乘，都在加。'], more: ['一句话拆成丝，穿过一层层，织成回答。'], hint: '用光标拨动丝线' },
  { id: 'yan', ch: '严', name: '严', len: 2.4, title: '严', lines: ['数字越短，画面越粗。', '给每一小块自己的尺度，', '细处又回来了。'], hint: '拖动中缝，左右对照' },
  { id: 'lian', ch: '连', name: '连', len: 3.4, title: '连', lines: ['八颗连成一台，', '七十二颗连成一柜。'], more: ['电送进去，热由水带走。'], hint: '点一只托盘，把它抽出来' },
  { id: 'he', ch: '合', name: '合', len: 2.0, title: '合', lines: ['再退远些，一座机房，又是一颗芯片。'], hint: '' },
];
let s = 0; for (const c of CHAPTERS) { c.start = +s.toFixed(4); s += c.len; c.end = +s.toFixed(4); }
export const TOTAL = +s.toFixed(4);
export const START = Object.fromEntries(CHAPTERS.map(c => [c.id, c.start]));
