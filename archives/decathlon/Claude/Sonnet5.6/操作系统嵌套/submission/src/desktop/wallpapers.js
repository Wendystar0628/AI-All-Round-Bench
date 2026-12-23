// 随项目交付的壁纸（tools/make-wallpapers.mjs 生成）
const url = (n) => 'app://nos/assets/wallpapers/' + n + '.svg';

export const WALLPAPERS = {
  dawn: { name: '晨光湖山', url: url('dawn') },
  meadow: { name: '午后丘陵', url: url('meadow') },
  night: { name: '极光之夜', url: url('night') },
  dune: { name: '黄昏沙丘', url: url('dune') },
};

export const ACCENTS = [
  { value: '#149c86', name: '松石' },
  { value: '#5b6ee1', name: '靛蓝' },
  { value: '#8a5bd6', name: '紫藤' },
  { value: '#d9704a', name: '陶橙' },
  { value: '#cf3f6e', name: '玫红' },
  { value: '#3d8c40', name: '苔绿' },
];
