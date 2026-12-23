// 全部属性、内容、节点、效果的定义（唯一来源：时间轴、属性、节点、表达式都从这里读取）
const N = (key, label, def, o = {}) => ({ key, label, type: 'num', def, ...o });
const V2 = (key, label, def, o = {}) => ({ key, label, type: 'vec2', def, ...o });
const V3 = (key, label, def, o = {}) => ({ key, label, type: 'vec3', def, ...o });
const C = (key, label, def, o = {}) => ({ key, label, type: 'color', def, ...o });
const B = (key, label, def, o = {}) => ({ key, label, type: 'bool', def, ...o });
const E = (key, label, def, opts, o = {}) => ({ key, label, type: 'enum', def, opts, ...o });
const PCT = { min: 0, max: 100, unit: '%' }, DEG = { unit: '°', step: 1 }, PX = { unit: 'px' }, POS = { min: 0, unit: 'px' };

export const FONTS = [
  { id: 'sans-black', name: '思源黑体 Black', range: '中文简繁 9 000+、拉丁、标点' }, { id: 'sans-medium', name: '思源黑体 Medium', range: '中文简繁 9 000+、拉丁、标点' },
  { id: 'serif-black', name: '思源宋体 Black', range: '中文简繁 9 000+、拉丁、标点' }, { id: 'brush', name: '马善政毛笔楷书', range: '简体 6 700+、拉丁' },
  { id: 'strokes', name: '笔顺楷体', range: '汉字 9 574 个，带笔顺与笔画中线；不含拉丁与标点' },
];
export const BLEND = [['normal', '正常'], ['add', '相加'], ['screen', '滤色'], ['multiply', '正片叠底'], ['overlay', '叠加']];
export const MATTE = [['alpha', 'Alpha'], ['alphaInv', 'Alpha 反转'], ['luma', '亮度'], ['lumaInv', '亮度反转']];

export const TR = [
  V3('anchor', '锚点', [0, 0, 0], PX), V3('position', '位置', [0, 0, 0], { spatial: true, ...PX }), V3('scale', '缩放', [100, 100, 100], { unit: '%', link: true }),
  N('rotX', 'X 旋转', 0, { ...DEG, d3: true }), N('rotY', 'Y 旋转', 0, { ...DEG, d3: true }), N('rotation', '旋转', 0, DEG), N('opacity', '不透明度', 100, PCT),
];
export const CAM_TR = [V3('position', '位置', [960, 540, -2666.7], { spatial: true, ...PX }), N('rotation', '滚转', 0, DEG)];
export const CAM = [V3('target', '目标点', [960, 540, 0], { spatial: true, ...PX }), N('fov', '视角', 39.6, { min: 1, max: 150, unit: '°' }), B('dof', '景深', false), N('focus', '对焦距离', 2666.7, { min: 1, ...PX }), N('aperture', '光圈', 20, { min: 0, unit: 'px' })];
export const LIGHT_TR = [V3('position', '位置', [500, 100, -900], { spatial: true, ...PX })];
export const LIGHT = [E('kind', '类型', 'dir', [['dir', '平行光'], ['point', '点光源'], ['spot', '聚光灯'], ['env', '环境光']]), C('color', '颜色', [1, 1, 1]), N('intensity', '强度', 100, { min: 0, unit: '%' }),
  V3('target', '目标点', [960, 540, 0], { spatial: true, when: l => ['dir', 'spot'].includes(l.opt.kind.v), ...PX }), N('cone', '锥角', 60, { min: 1, max: 170, ...DEG, when: l => l.opt.kind.v === 'spot' }), N('feather', '锥角羽化', 40, { ...PCT, when: l => l.opt.kind.v === 'spot' }),
  N('falloff', '衰减半径', 0, { ...POS, tip: '0 为不衰减', when: l => ['point', 'spot'].includes(l.opt.kind.v) }), B('shadow', '投射阴影', true, { when: l => l.opt.kind.v !== 'env' }), N('dark', '阴影浓度', 100, { ...PCT, when: l => l.opt.kind.v !== 'env' }), N('size', '光源大小', 20, { ...POS, tip: '越大阴影边缘越柔', when: l => l.opt.kind.v !== 'env' }),
  C('sky', '天空色', [.42, .5, .62], { when: l => l.opt.kind.v === 'env' }), C('ground', '地面色', [.16, .13, .11], { when: l => l.opt.kind.v === 'env' }), C('key', '灯箱色', [1, .95, .88], { when: l => l.opt.kind.v === 'env' }), N('softbox', '灯箱强度', 100, { min: 0, unit: '%', when: l => l.opt.kind.v === 'env' }), N('rot', '环境旋转', 0, { ...DEG, when: l => l.opt.kind.v === 'env' }), N('ao', '天光遮蔽', 60, { ...PCT, when: l => l.opt.kind.v === 'env' })];
export const STYLE = [B('fillOn', '填充', true), C('fill', '填充颜色', [.93, .93, .92]), N('fillOp', '填充不透明度', 100, PCT), B('strokeOn', '描边', false), C('stroke', '描边颜色', [1, .54, .24]), N('strokeW', '描边宽度', 6, { ...POS, step: .5 }), N('strokeOp', '描边不透明度', 100, PCT),
  E('cap', '端点', 'round', [['butt', '平头'], ['round', '圆头'], ['square', '方头']]), E('join', '连接', 'round', [['miter', '尖角'], ['round', '圆角'], ['bevel', '斜角']]), E('order', '绘制顺序', 'stroke', [['stroke', '描边在上'], ['fill', '填充在上']])];
export const MAT3 = [C('base', '基础色', [.62, .64, .67]), N('metal', '金属度', 100, PCT), N('rough', '粗糙度', 32, PCT), C('emit', '发光颜色', [1, .36, .08]), N('emitI', '发光强度', 0, { min: 0, unit: '%' }), N('emitVar', '发光斑驳', 0, PCT), N('opacity', '材质不透明度', 100, PCT),
  N('bump', '锻纹强度', 0, PCT), N('bumpS', '锻纹尺度', 60, { min: 2, ...PX }), N('scale', '氧化斑', 0, PCT), B('cast', '投射阴影', true), B('recv', '接收阴影', true)];
export const MATP = [B('lit', '接受灯光', true), B('cast', '投射阴影', false), B('recv', '接收阴影', true), N('metal', '金属度', 0, PCT), N('rough', '粗糙度', 70, PCT), N('bump', '锻纹强度', 0, PCT), N('bumpS', '锻纹尺度', 60, { min: 2, ...PX })];
export const PART = [E('mode', '混合', 'add', [['add', '相加（发光）'], ['normal', '正常']]), E('sprite', '外形', 'soft', [['soft', '柔光点'], ['disc', '圆盘'], ['square', '方片'], ['ball', '受光圆球']]),
  N('size0', '起始大小', 10, POS), N('size1', '结束大小', 2, POS), N('sizeR', '大小随机', 40, PCT), C('col0', '起始颜色', [1, .92, .7]), C('col1', '中段颜色', [1, .5, .12]), C('col2', '结束颜色', [.6, .08, .02]), N('op0', '起始不透明度', 100, PCT), N('op1', '结束不透明度', 0, PCT), N('gain', '亮度', 100, { min: 0, unit: '%' }),
  B('trail', '拖尾', true), N('trailLen', '拖尾时长', .12, { min: 0, max: 3, step: .01, unit: 's' }), N('trailW', '拖尾宽度', 60, { min: 0, unit: '%' }), C('trailCol', '拖尾颜色', [1, .45, .1]), N('trailFade', '拖尾消退', 100, PCT), N('seed', '随机种子', 1, { step: 1, min: 0 }), N('max', '粒子上限', 4000, { step: 100, min: 1, max: 20000 })];
export const AUD = [E('inst', '音色', 'anvil', [['anvil', '铁砧'], ['thud', '重锤'], ['taiko', '大鼓'], ['kick', '低鼓'], ['tick', '木梆'], ['brush', '笔触'], ['drone', '低鸣'], ['pad', '弦垫'], ['pluck', '拨弦'], ['bell', '钟磬'], ['hiss', '淬火蒸汽'], ['riser', '风箱上行'], ['bass', '低音'], ['ember', '炭火噼啪']]),
  N('vol', '音量', 80, { min: 0, max: 200, unit: '%' }), N('pan', '声像', 0, { min: -100, max: 100 }), N('tune', '移调', 0, { min: -36, max: 36, step: 1, unit: '半音' }), N('attack', '起音', 5, { min: 0, unit: 'ms' }), N('decay', '衰减', 100, { min: 5, max: 400, unit: '%' }), N('tone', '明亮度', 50, PCT), N('drive', '饱和', 0, PCT), N('verb', '混响', 25, PCT)];

export const EMIT = { emitter: { label: '发射器', params: [E('from', '发射自', 'point', [['point', '点'], ['curve', '曲线'], ['surface', '表面']]), V3('position', '位置', [960, 540, 0], { spatial: true, ...PX }), N('rate', '每秒数量', 120, { min: 0, max: 100000 }), N('burst', '起始爆发', 0, { min: 0, step: 1 }),
  E('dirMode', '方向', 'normal', [['normal', '沿法线'], ['dir', '指定方向'], ['radial', '四面八方'], ['tangent', '沿切线']]), V3('dir', '指定方向', [0, -1, 0]), N('spread', '扩散角', 30, { min: 0, max: 180, unit: '°' }), N('speed', '初速度', 400, { min: 0, unit: 'px/s' }), N('speedR', '速度随机', 40, PCT), N('life', '寿命', 1.4, { min: .02, step: .05, unit: 's' }), N('lifeR', '寿命随机', 40, PCT), N('drag', '阻力', .3, { min: 0, step: .05 }), N('inherit', '继承运动', 30, { min: 0, unit: '%' }), N('size', '大小倍率', 100, { min: 0, unit: '%' })],
  ports: [{ k: 'src', label: '发射几何', t: 'geo' }, { k: 'mask', label: '发射权重', t: 'field' }] } };
export const FORCE = {
  gravity: { label: '重力', params: [V3('g', '加速度', [0, 900, 0], { unit: 'px/s²' })] }, wind: { label: '方向力', params: [V3('dir', '方向', [1, 0, 0]), N('str', '强度', 300, { unit: 'px/s²' }), N('turb', '湍动', 0, PCT)] },
  attract: { label: '吸引／排斥', params: [V3('position', '位置', [960, 540, 0], { spatial: true, ...PX }), N('str', '强度', 800, { tip: '正值吸引，负值排斥', unit: 'px/s²' }), N('radius', '影响半径', 600, POS)] },
  fforce: { label: '空间场', params: [N('str', '强度', 600, { unit: 'px/s²' }), E('mode', '方式', 'acc', [['acc', '作为力'], ['vel', '带动速度']])], ports: [{ k: 'field', label: '场', t: 'field' }] },
};
export const COLL = { collider: { label: '碰撞体', params: [N('bounce', '弹性', 45, PCT), N('fric', '摩擦', 25, PCT), N('gap', '表面间隙', 1, { min: 0, step: .5, ...PX }), B('tint', '碰撞变色', false), C('col', '碰撞颜色', [1, .3, .08]), N('lifeK', '碰撞后寿命', 100, { min: 0, max: 300, unit: '%' }), N('sec', '次级发射', 0, { min: 0, max: 40, step: 1, unit: '颗' }), N('secMin', '触发速度', 200, { min: 0, unit: 'px/s' }), N('secSpeed', '次级速度', 260, { min: 0, unit: 'px/s' }), N('secLife', '次级寿命', .5, { min: .02, step: .05, unit: 's' }), N('secSize', '次级大小', 60, { min: 0, unit: '%' })], ports: [{ k: 'src', label: '碰撞几何', t: 'geo' }] } };
export const MASK = { mask: { label: '蒙版', params: [{ key: 'path', label: '蒙版路径', type: 'path', def: [] }, E('mode', '模式', 'add', [['add', '相加'], ['sub', '相减'], ['int', '交集']]), B('inv', '反转', false), N('feather', '羽化', 0, POS), N('expand', '扩展', 0, PX), N('opacity', '不透明度', 100, PCT)] } };

export const FX = {
  blur: { label: '高斯模糊', params: [N('r', '模糊度', 12, POS)] },
  glow: { label: '发光', params: [N('th', '阈值', 60, PCT), N('r', '半径', 40, POS), N('i', '强度', 100, { min: 0, unit: '%' }), C('tint', '染色', [1, 1, 1])] },
  shadow: { label: '投影', params: [C('col', '阴影颜色', [0, 0, 0]), N('op', '不透明度', 60, PCT), N('ang', '方向', 135, DEG), N('dist', '距离', 16, POS), N('soft', '柔和度', 20, POS), B('only', '仅阴影', false)] },
  hsl: { label: '色相／饱和度／亮度', params: [N('h', '色相', 0, DEG), N('s', '饱和度', 0, { min: -100, max: 100 }), N('l', '亮度', 0, { min: -100, max: 100 }), B('colorize', '着色', false)] },
  expo: { label: '曝光与对比度', params: [N('e', '曝光', 0, { step: .05 }), N('c', '对比度', 0, { min: -100, max: 100 }), N('g', '灰度系数', 1, { min: .1, max: 5, step: .01 })] },
  tint: { label: '双色映射', params: [C('a', '暗部映射到', [0, 0, 0]), C('b', '亮部映射到', [1, 1, 1]), N('mix', '混合', 100, PCT)] },
  fill: { label: '填色', params: [C('c', '颜色', [1, .4, .1]), N('mix', '混合', 100, PCT)] },
  dirblur: { label: '方向模糊', params: [N('ang', '方向', 0, DEG), N('len', '长度', 30, POS)] },
  vignette: { label: '暗角', params: [N('amt', '强度', 50, PCT), N('size', '范围', 60, PCT), N('soft', '柔和', 60, PCT)] },
  grain: { label: '颗粒', params: [N('amt', '强度', 12, PCT), N('size', '颗粒大小', 1.5, { min: .5, step: .1 }), B('move', '随时间变化', true)] },
  chroma: { label: '色差', params: [N('amt', '偏移', 4, { ...PX, step: .5 })] },
  displace: { label: '湍流置换', params: [N('amt', '强度', 20, PX), N('size', '尺度', 120, { min: 2, ...PX }), N('evo', '演化', 0, { step: .05 })] },
  slider: { label: '滑块控制', ctl: true, params: [N('v', '滑块', 0)] }, angle: { label: '角度控制', ctl: true, params: [N('v', '角度', 0, DEG)] }, color: { label: '颜色控制', ctl: true, params: [C('v', '颜色', [1, .5, .2])] }, point: { label: '点控制', ctl: true, params: [V3('v', '点', [0, 0, 0], { spatial: true })] },
};
const geoIn = [{ k: 'geo', label: '几何', t: 'geo' }], geoOut = [{ k: 'geo', label: '几何', t: 'geo' }], fOut = [{ k: 'field', label: '场', t: 'field' }];
const RANGE = [V3('position', '位置', [960, 540, 0], { spatial: true, ...PX }), N('radius', '影响半径', 300, { min: 0, ...PX, tip: '0 为无限范围' }), N('soft', '边缘柔化', 60, PCT)];
const AX = [['x', 'X'], ['y', 'Y'], ['z', 'Z']];
export const SEL_AN = [E('basis', '依据', 'char', [['char', '字'], ['word', '词'], ['line', '行']]), N('s', '起点', 0, PCT), N('e', '终点', 100, PCT), N('o', '偏移', 0, { min: -200, max: 200, unit: '%' }), N('soft', '软边', 0, PCT), E('shape', '形状', 'sq', [['sq', '方形'], ['up', '上斜坡'], ['down', '下斜坡'], ['tri', '三角'], ['round', '圆滑']])];
export const OPS = {
  // —— 源
  rect: { cat: '图形源', label: '矩形', src: 1, params: [V2('size', '大小', [400, 240], PX), V2('position', '位置', [0, 0], PX), N('round', '圆角', 0, POS)] },
  ellipse: { cat: '图形源', label: '椭圆', src: 1, params: [V2('size', '大小', [300, 300], PX), V2('position', '位置', [0, 0], PX)] },
  star: { cat: '图形源', label: '多边星形', src: 1, params: [E('kind', '类型', 'star', [['star', '星形'], ['poly', '多边形']]), N('n', '点数', 5, { min: 3, max: 200, step: 1 }), V2('position', '位置', [0, 0], PX), N('r1', '外半径', 160, POS), N('r2', '内半径', 70, POS), N('rot', '旋转', 0, DEG)] },
  path: { cat: '图形源', label: '路径', src: 1, params: [{ key: 'path', label: '路径', type: 'path', def: [] }] },
  text: { cat: '图形源', label: '文字', src: 1, params: [{ key: 'text', label: '源文本', type: 'text', def: '文字' }, E('font', '字体', 'sans-black', FONTS.map(f => [f.id, f.name])), N('size', '字号', 160, { min: 1, ...PX }), N('leading', '行距', 120, { min: 0, unit: '%' }), N('tracking', '字距', 0, { step: 5 }), E('align', '对齐', 'center', [['left', '左对齐'], ['center', '居中'], ['right', '右对齐']])] },
  box: { cat: '实体源', label: '立方体', src: 1, d3: 1, params: [V3('size', '大小', [200, 200, 200], PX), V3('position', '位置', [0, 0, 0], PX), N('bevel', '倒角', 6, POS), N('seg', '细分', 6, { min: 1, max: 60, step: 1 })] },
  sphere: { cat: '实体源', label: '球体', src: 1, d3: 1, params: [N('r', '半径', 120, POS), V3('position', '位置', [0, 0, 0], PX), N('seg', '细分', 48, { min: 6, max: 160, step: 1 })] },
  cyl: { cat: '实体源', label: '圆柱', src: 1, d3: 1, params: [N('r', '底半径', 80, POS), N('r2', '顶半径', 80, POS), N('h', '高度', 260, POS), V3('position', '位置', [0, 0, 0], PX), E('axis', '轴向', 'y', AX), N('bevel', '倒角', 4, POS), N('seg', '细分', 48, { min: 3, max: 160, step: 1 }), N('hseg', '高度分段', 8, { min: 1, max: 100, step: 1 })] },
  torus: { cat: '实体源', label: '圆环', src: 1, d3: 1, params: [N('r', '环半径', 130, POS), N('r2', '管半径', 40, POS), V3('position', '位置', [0, 0, 0], PX), N('seg', '细分', 64, { min: 6, max: 200, step: 1 })] },
  gridm: { cat: '实体源', label: '网格平面', src: 1, d3: 1, params: [V2('size', '大小', [800, 800], PX), V3('position', '位置', [0, 0, 0], PX), N('seg', '细分', 40, { min: 1, max: 200, step: 1 })] },
  // —— 路径
  trim: { cat: '路径处理', label: '修剪路径', params: [N('s', '开始', 0, PCT), N('e', '结束', 100, PCT), N('o', '偏移', 0, DEG), E('mode', '多条路径', 'each', [['each', '同时'], ['seq', '依次']])] },
  repeater: { cat: '路径处理', label: '重复器', params: [N('n', '副本数', 3, { min: 0, max: 500, step: 1 }), N('o', '偏移', 0, { step: .1 }), V2('anchor', '锚点', [0, 0], PX), V2('position', '位置', [120, 0], PX), V2('scale', '缩放', [100, 100], { unit: '%' }), N('rot', '旋转', 0, DEG), N('op0', '起始不透明度', 100, PCT), N('op1', '结束不透明度', 100, PCT)] },
  boolean: { cat: '路径处理', label: '布尔运算', params: [E('mode', '方式', 'union', [['union', '并集'], ['diff', '差集'], ['inter', '交集'], ['xor', '排除重叠']])], ins: [{ k: 'geo', label: 'A', t: 'geo' }, { k: 'b', label: 'B', t: 'geo', multi: 1 }] },
  offset: { cat: '路径处理', label: '偏移路径', params: [N('d', '距离', 10, PX), E('join', '转角', 'round', [['round', '圆角'], ['miter', '尖角'], ['bevel', '斜角']])] },
  round: { cat: '路径处理', label: '圆角', params: [N('r', '半径', 20, POS)] },
  outline: { cat: '路径处理', label: '描边转轮廓', params: [N('w', '宽度', 20, POS), E('cap', '端点', 'round', [['butt', '平头'], ['round', '圆头'], ['square', '方头']]), E('join', '连接', 'round', [['miter', '尖角'], ['round', '圆角'], ['bevel', '斜角']])] },
  roughen: { cat: '路径处理', label: '毛边', params: [N('amt', '强度', 6, PX), N('size', '尺度', 40, { min: 1, ...PX }), N('evo', '演化', 0, { step: .05 }), N('seed', '种子', 1, { step: 1 })] },
  morph: { cat: '路径处理', label: '路径形变', params: [N('u', '进度', 50, PCT)], ins: [{ k: 'geo', label: '起始', t: 'geo' }, { k: 'b', label: '目标', t: 'geo' }] },
  write: { cat: '路径处理', label: '笔画书写', params: [N('u', '进度', 100, PCT), E('pace', '节奏', 'len', [['len', '按笔画长度'], ['each', '每笔等时']]), N('gap', '笔间停顿', 15, { min: 0, max: 90, unit: '%' }), B('ease', '起收笔缓动', false)], outs: [{ k: 'geo', label: '几何', t: 'geo' }, { k: 'tip', label: '笔尖位置', t: 'vec' }, { k: 'pen', label: '落笔', t: 'num' }] },
  center: { cat: '变换与分布', label: '居中', params: [E('mode', '方式', 'xy', [['xy', '水平与垂直'], ['x', '仅水平'], ['xyz', '三轴']])] },
  xform: { cat: '变换与分布', label: '变换', params: [V3('position', '位置', [0, 0, 0], PX), V3('rot', '旋转', [0, 0, 0], DEG), V3('scale', '缩放', [100, 100, 100], { unit: '%' }), V3('anchor', '锚点', [0, 0, 0], PX)] },
  textAnim: { cat: '路径处理', label: '文字动画器', params: [...SEL_AN, V2('position', '位置', [0, 0], PX), N('rot', '旋转', 0, DEG), V2('scale', '缩放', [100, 100], { unit: '%' }), N('op', '不透明度', 100, PCT)] },
  paint: { cat: '路径处理', label: '着色', params: [E('mode', '方式', 'flat', [['flat', '统一'], ['ramp', '按序渐变'], ['rand', '随机混合']]), C('a', '颜色 A', [1, .54, .24]), C('b', '颜色 B', [.4, .65, .85]), N('seed', '种子', 1, { step: 1 })] },
  // —— 网格
  tri: { cat: '网格与变形', label: '三角网格', params: [N('size', '网格尺寸', 40, { min: 4, ...PX })] },
  puppet: { cat: '网格与变形', label: '图钉变形', params: [N('size', '网格尺寸', 34, { min: 6, ...PX }), N('stiff', '刚性迭代', 10, { min: 1, max: 40, step: 1 }), B('show', '显示网格', true)], pins: 1 },
  extrude: { cat: '网格与变形', label: '挤出', params: [N('depth', '深度', 80, POS), N('bevel', '倒角宽', 6, POS), N('bevelD', '倒角深', 100, { min: 0, max: 300, unit: '%' }), N('bseg', '倒角分段', 3, { min: 1, max: 12, step: 1 }), N('size', '网格尺寸', 40, { min: 6, ...PX }), N('dseg', '深度分段', 3, { min: 1, max: 60, step: 1 }), E('align', '对齐', 'center', [['center', '居中'], ['front', '向后'], ['back', '向前']])] },
  bend: { cat: '网格与变形', label: '弯曲', params: [N('ang', '角度', 45, DEG), E('axis', '沿轴', 'x', AX), E('to', '弯向', 'z', AX), N('c', '中心', 0, PX), N('len', '范围长度', 0, { min: 0, tip: '0 为自动', ...PX })] },
  twist: { cat: '网格与变形', label: '扭转', params: [N('ang', '角度', 90, DEG), E('axis', '绕轴', 'y', AX), V3('c', '中心', [0, 0, 0], PX), N('len', '范围长度', 0, { min: 0, tip: '0 为自动', ...PX })] },
  taper: { cat: '网格与变形', label: '锥化', params: [N('amt', '收缩', 50, { min: -200, max: 100, unit: '%' }), E('axis', '沿轴', 'y', AX)] },
  fdeform: { cat: '网格与变形', label: '场变形', params: [N('amt', '强度', 60, PX), E('mode', '方向', 'vec', [['vec', '场的矢量'], ['normal', '沿法线'], ['dir', '指定方向'], ['flat', '压向平面']]), V3('dir', '指定方向', [0, 0, 1])], ins: [{ k: 'geo', label: '几何', t: 'geo' }, { k: 'field', label: '场', t: 'field' }] },
  fheat: { cat: '网格与变形', label: '场控发光', params: [N('base', '基础', 100, { min: 0, unit: '%' }), N('add', '场增量', 200, { unit: '%' })], ins: [{ k: 'geo', label: '几何', t: 'geo' }, { k: 'field', label: '场', t: 'field' }] },
  merge: { cat: '变换与分布', label: '合并几何', params: [], ins: [{ k: 'geo', label: '几何', t: 'geo', multi: 1 }] },
  // —— 分布
  scatter: { cat: '变换与分布', label: '表面散布', params: [N('n', '数量', 60, { min: 0, max: 5000, step: 1 }), N('seed', '种子', 1, { step: 1 })], outs: [{ k: 'geo', label: '点', t: 'geo' }], nodeOnly: 1 },
  along: { cat: '变换与分布', label: '沿路径分布', params: [N('n', '数量', 12, { min: 1, max: 2000, step: 1 }), N('o', '偏移', 0, { unit: '%' })], outs: [{ k: 'geo', label: '点', t: 'geo' }], nodeOnly: 1 },
  gridp: { cat: '变换与分布', label: '阵列点', src: 1, params: [N('nx', '列', 5, { min: 1, max: 100, step: 1 }), N('ny', '行', 3, { min: 1, max: 100, step: 1 }), N('nz', '层', 1, { min: 1, max: 30, step: 1 }), V3('gap', '间距', [140, 140, 140], PX)], outs: [{ k: 'geo', label: '点', t: 'geo' }], nodeOnly: 1 },
  instance: { cat: '变换与分布', label: '实例化到点', params: [N('scale', '缩放', 100, { min: 0, unit: '%' }), N('scaleR', '缩放随机', 0, PCT), N('rotR', '旋转随机', 0, { min: 0, max: 360, unit: '°' }), B('align', '对齐法线', true), N('seed', '种子', 1, { step: 1 }), N('fs', '场控缩放', 0, { unit: '%' })], ins: [{ k: 'geo', label: '实例', t: 'geo' }, { k: 'pts', label: '点', t: 'geo' }, { k: 'field', label: '场', t: 'field' }], nodeOnly: 1 },
  // —— 场
  fFall: { cat: '空间场', label: '距离衰减场', field: 1, params: [...RANGE, N('str', '强度', 100, { unit: '%' }), V3('scale', '形状比例', [100, 100, 100], { unit: '%' })], ins: [], outs: fOut, nodeOnly: 1 },
  fNoise: { cat: '空间场', label: '噪声场', field: 1, params: [...RANGE.map(d => d.key === 'radius' ? { ...d, def: 0 } : d), N('str', '强度', 100, { unit: '%' }), N('size', '尺度', 200, { min: 1, ...PX }), N('evo', '演化', 0, { step: .05 }), N('seed', '种子', 1, { step: 1 })], ins: [], outs: fOut, nodeOnly: 1 },
  fVortex: { cat: '空间场', label: '旋涡场', field: 1, params: [...RANGE, N('str', '强度', 100, { unit: '%' }), V3('axis', '轴向', [0, 0, 1]), N('pull', '向心', 0, { min: -100, max: 100, unit: '%' })], ins: [], outs: fOut, nodeOnly: 1 },
  fDir: { cat: '空间场', label: '方向场', field: 1, params: [...RANGE.map(d => d.key === 'radius' ? { ...d, def: 0 } : d), V3('dir', '方向', [0, -1, 0]), N('str', '强度', 100, { unit: '%' })], ins: [], outs: fOut, nodeOnly: 1 },
  fMix: { cat: '空间场', label: '场混合', field: 1, params: [E('mode', '方式', 'add', [['add', '相加'], ['mul', '相乘'], ['max', '取大'], ['min', '取小'], ['sub', '相减'], ['lerp', '插值']]), N('u', '权重', 50, PCT)], ins: [{ k: 'a', label: '场 A', t: 'field' }, { k: 'b', label: '场 B', t: 'field', multi: 1 }], outs: fOut, nodeOnly: 1 },
  fRemap: { cat: '空间场', label: '场重映射', field: 1, params: [N('gain', '增益', 100, { unit: '%' }), N('bias', '偏置', 0, { unit: '%' }), B('inv', '反转', false), B('clip', '限制 0–1', true)], ins: [{ k: 'a', label: '场', t: 'field' }], outs: fOut, nodeOnly: 1 },
  // —— 数值
  vNum: { cat: '数值与颜色', label: '数值', params: [N('v', '数值', 1)], ins: [], outs: [{ k: 'out', label: '数值', t: 'num' }], nodeOnly: 1 },
  vVec: { cat: '数值与颜色', label: '向量', params: [N('x', 'X', 0), N('y', 'Y', 0), N('z', 'Z', 0)], ins: [], outs: [{ k: 'out', label: '向量', t: 'vec' }], nodeOnly: 1 },
  vCol: { cat: '数值与颜色', label: '颜色', params: [C('c', '颜色', [1, .54, .24])], ins: [], outs: [{ k: 'out', label: '颜色', t: 'color' }], nodeOnly: 1 },
  vTime: { cat: '数值与颜色', label: '时间', params: [N('k', '倍率', 1, { step: .1 })], ins: [], outs: [{ k: 'out', label: '秒', t: 'num' }], nodeOnly: 1 },
  vMath: { cat: '数值与颜色', label: '数学运算', params: [E('op', '运算', 'add', [['add', 'A + B'], ['sub', 'A − B'], ['mul', 'A × B'], ['div', 'A ÷ B'], ['pow', 'A 的 B 次方'], ['min', '较小'], ['max', '较大'], ['mod', '取余'], ['sin', 'sin(A)·B'], ['abs', '|A|']]), N('a', 'A', 0), N('b', 'B', 1)], ins: [], outs: [{ k: 'out', label: '结果', t: 'num' }], nodeOnly: 1 },
  vMap: { cat: '数值与颜色', label: '映射范围', params: [N('x', '输入', 0), N('a', '输入下限', 0), N('b', '输入上限', 1), N('c', '输出下限', 0), N('d', '输出上限', 100), B('ease', '缓动', false)], ins: [], outs: [{ k: 'out', label: '结果', t: 'num' }], nodeOnly: 1 },
  vWave: { cat: '数值与颜色', label: '波形', params: [E('kind', '波形', 'sin', [['sin', '正弦'], ['tri', '三角'], ['sq', '方波'], ['saw', '锯齿'], ['noise', '噪声']]), N('f', '频率', 1, { step: .1 }), N('amp', '幅度', 1), N('bias', '偏置', 0), N('ph', '相位', 0, { step: .05 })], ins: [], outs: [{ k: 'out', label: '数值', t: 'num' }], nodeOnly: 1 },
  vSplit: { cat: '数值与颜色', label: '拆分向量', params: [V3('v', '向量', [0, 0, 0])], ins: [], outs: [{ k: 'x', label: 'X', t: 'num' }, { k: 'y', label: 'Y', t: 'num' }, { k: 'z', label: 'Z', t: 'num' }], nodeOnly: 1 },
  vMixC: { cat: '数值与颜色', label: '混合颜色', params: [C('a', '颜色 A', [1, .54, .24]), C('b', '颜色 B', [.2, .3, .45]), N('u', '比例', 50, PCT)], ins: [], outs: [{ k: 'out', label: '颜色', t: 'color' }], nodeOnly: 1 },
  info: { cat: '数值与颜色', label: '几何信息', params: [], ins: geoIn, outs: [{ k: 'center', label: '中心', t: 'vec' }, { k: 'size', label: '尺寸', t: 'vec' }, { k: 'count', label: '顶点数', t: 'num' }], nodeOnly: 1 },
  // —— 组
  group: { cat: '组', label: '节点组', params: [], ins: [], outs: [], nodeOnly: 1, group: 1 }, gIn: { cat: '组', label: '组输入', params: [], ins: [], outs: [], nodeOnly: 1, inner: 1 }, gOut: { cat: '组', label: '组输出', params: [], ins: [], outs: [], nodeOnly: 1, inner: 1 },
  note: { cat: '组', label: '注释', params: [{ key: 'text', label: '内容', type: 'str', def: '说明' }], ins: [], outs: [], nodeOnly: 1 },
};
for (const k in OPS) { const o = OPS[k]; o.type = k; o.ins ??= o.src ? [] : geoIn; o.outs ??= geoOut; }
export const PIN = { pin: { label: '图钉', params: [V2('rest', '绑定点', [0, 0], { ...PX, noKey: true }), V2('position', '位置', [0, 0], { spatial: true, ...PX }), E('kind', '类型', 'pos', [['pos', '位置'], ['adv', '位置 + 旋转 + 缩放']]), N('rot', '旋转', 0, { ...DEG, when: i => i.p.kind.v === 'adv' }), N('scale', '缩放', 100, { min: 1, unit: '%', when: i => i.p.kind.v === 'adv' }), N('r', '控制半径', 60, { ...POS, when: i => i.p.kind.v === 'adv' })] } };
export const TYPES = {
  shape: { label: '形状', color: '#5aa9e6' }, text: { label: '文字', color: '#e8c15a' }, null: { label: '空对象', color: '#9aa0a8' }, adjust: { label: '调整', color: '#b48ce0' }, precomp: { label: '预合成', color: '#c79a6b' },
  camera: { label: '摄像机', color: '#7fd1b0' }, light: { label: '灯光', color: '#ffe08a' }, geo3d: { label: '三维几何', color: '#ff8a3d' }, particle: { label: '粒子', color: '#ff6257' }, audio: { label: '音色', color: '#69c56e' },
};
export const itemDef = type => OPS[type] || FX[type] || EMIT[type] || FORCE[type] || COLL[type] || MASK[type] || PIN[type];
export const PORT_COLOR = { num: '#a3b1bf', vec: '#8d93f0', color: '#f0cf4e', geo: '#4fc3a1', field: '#ff8a3d', any: '#888' };
export const PORT_NAME = { num: '标量', vec: '向量', color: '颜色', geo: '几何', field: '场', any: '任意' };
export const paramPort = d => d.type === 'num' ? 'num' : d.type === 'vec2' || d.type === 'vec3' ? 'vec' : d.type === 'color' ? 'color' : null;
