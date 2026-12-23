// 图层属性清单：属性面板、时间轴、曲线视图共用
import { isProp, isAnimated } from '../core/anim.js';
import { EFFECTS, SHAPE_OPS, DEFORMERS } from '../core/project.js';
import { INSTRUMENTS } from '../audio/synth.js';

const n = (path, label, opts) => ({ path, label, ...(opts || {}) });

export function transformItems(layer) {
  const out = [];
  if (layer.type === 'audio') return out;
  if (layer.type === 'camera') {
    out.push(n('transform.position', '位置', { dims: 3, spatial: true }), n('camera.pointOfInterest', '目标点', { dims: 3, spatial: true }), n('transform.rotation', '翻滚', { unit: '°' }));
    return out;
  }
  if (layer.type === 'light') {
    out.push(n('transform.position', '位置', { dims: 3, spatial: true }), n('light.target', '目标点', { dims: 3 }), n('transform.opacity', '亮度比例', { unit: '%', min: 0, max: 100 }));
    return out;
  }
  const d3 = layer.threeD;
  out.push(
    n('transform.anchorPoint', '锚点', { dims: d3 ? 3 : 2 }),
    n('transform.position', '位置', { dims: d3 ? 3 : 2, spatial: true }),
    n('transform.scale', '缩放', { dims: d3 ? 3 : 2, unit: '%' }),
  );
  if (d3) out.push(n('transform.xRotation', 'X 旋转', { unit: '°' }), n('transform.yRotation', 'Y 旋转', { unit: '°' }), n('transform.rotation', 'Z 旋转', { unit: '°' }));
  else out.push(n('transform.rotation', '旋转', { unit: '°' }));
  if (!['null', 'field'].includes(layer.type)) out.push(n('transform.opacity', '不透明度', { unit: '%', min: 0, max: 100 }));
  return out;
}

export function layerGroups(comp, layer) {
  const g = [];
  const L = layer;
  if (L.type !== 'audio') g.push({ id: 'transform', title: '变换', items: transformItems(L) });
  if (L.type === 'camera') {
    g.push({ id: 'camera', title: '镜头', items: [n('camera.fov', '视角', { unit: '°', min: 1, max: 160 }), n('camera.focusDistance', '对焦距离', { min: 1 }), n('camera.aperture', '光圈', { min: 0 })] });
  }
  if (L.type === 'light') g.push({ id: 'light', title: '灯光', items: [n('light.color', '颜色'), n('light.intensity', '强度', { unit: '%', min: 0 }), n('light.softness', '阴影柔和', { min: 0, max: 20 }), n('light.range', '衰减距离', { min: 1 })] });
  if (L.type === 'solid') g.push({ id: 'solid', title: '纯色', items: [n('solid.color', '颜色')] });
  if (L.type === 'text') {
    g.push({ id: 'text', title: '文字', items: [n('text.source', '源文本', { multiline: true }), n('text.size', '字号', { min: 1 }), n('text.lineHeight', '行距', { unit: '%' }), n('text.tracking', '字距'), n('text.fill', '填充色'), n('text.strokeColor', '描边色'), n('text.strokeWidth', '描边宽', { min: 0 })] });
    for (const a of L.text.animators) {
      const b = `text.animators.${a.id}`;
      g.push({ id: `anim.${a.id}`, title: `文字动画器「${a.name}」`, animator: a, items: [n(`${b}.start`, '起点', { unit: '%' }), n(`${b}.end`, '终点', { unit: '%' }), n(`${b}.offset`, '偏移', { unit: '%' }), n(`${b}.smoothness`, '软边', { unit: '%', min: 0, max: 100 }), n(`${b}.position`, '位置', { dims: 2 }), n(`${b}.rotation`, '旋转', { unit: '°' }), n(`${b}.scale`, '缩放', { unit: '%' }), n(`${b}.opacity`, '不透明度', { unit: '%', min: 0, max: 100 })] });
    }
  }
  if (L.type === 'shape') {
    for (const it of L.shape.items) {
      const b = `shape.items.${it.id}`;
      const items = [];
      if (it.type === 'path') items.push(n(`${b}.path`, '路径'));
      else {
        items.push(n(`${b}.position`, '位置', { dims: 2 }));
        if (it.size) items.push(n(`${b}.size`, '大小', { dims: 2 }));
        if (it.roundness) items.push(n(`${b}.roundness`, '圆角', { min: 0 }));
        if (it.points) items.push(n(`${b}.points`, '边数', { min: 3 }), n(`${b}.radius`, '外半径', { min: 0 }), n(`${b}.rotation`, '旋转', { unit: '°' }));
        if (it.inner) items.push(n(`${b}.inner`, '内半径', { min: 0 }));
      }
      g.push({ id: `item.${it.id}`, title: `图形 · ${it.name}`, shapeItem: it, items });
    }
    for (const op of L.shape.ops) {
      const b = `shape.ops.${op.id}`;
      const items = [];
      if (op.type === 'trim') items.push(n(`${b}.start`, '开始', { unit: '%', min: 0, max: 100 }), n(`${b}.end`, '结束', { unit: '%', min: 0, max: 100 }), n(`${b}.offset`, '偏移', { unit: '°' }), n(`${b}.mode`, '方式', { options: [['simultaneous', '同时'], ['sequential', '依次']] }));
      if (op.type === 'repeater') items.push(n(`${b}.copies`, '副本数', { min: 0, max: 200 }), n(`${b}.offset`, '偏移'), n(`${b}.position`, '位置', { dims: 2 }), n(`${b}.rotation`, '旋转', { unit: '°' }), n(`${b}.scale`, '缩放', { unit: '%' }), n(`${b}.anchor`, '锚点', { dims: 2 }), n(`${b}.startOpacity`, '起始不透明', { unit: '%' }), n(`${b}.endOpacity`, '结束不透明', { unit: '%' }));
      if (op.type === 'merge') items.push(n(`${b}.mode`, '方式', { options: [['union', '并集'], ['subtract', '差集'], ['intersect', '交集'], ['exclude', '排除重叠']] }));
      if (op.type === 'offset') items.push(n(`${b}.amount`, '数量'), n(`${b}.join`, '转角', { options: [['round', '圆角'], ['miter', '尖角'], ['square', '斜角']] }));
      if (op.type === 'round') items.push(n(`${b}.radius`, '半径', { min: 0 }));
      if (op.type === 'wiggle') items.push(n(`${b}.amount`, '大小', { min: 0 }), n(`${b}.size`, '细节间距', { min: 2 }), n(`${b}.speed`, '速度'));
      g.push({ id: `op.${op.id}`, title: `算子 · ${SHAPE_OPS[op.type]}`, shapeOp: op, items });
    }
    g.push({ id: 'fill', title: '填充', fill: true, items: [n('shape.fill.color', '颜色'), n('shape.fill.opacity', '不透明度', { unit: '%', min: 0, max: 100 }), n('shape.fill.color2', '渐变色'), n('shape.fill.gradientAngle', '渐变角', { unit: '°' })] });
    g.push({ id: 'stroke', title: '描边', stroke: true, items: [n('shape.stroke.color', '颜色'), n('shape.stroke.width', '宽度', { min: 0 }), n('shape.stroke.opacity', '不透明度', { unit: '%', min: 0, max: 100 })] });
  }
  if (L.type === 'precomp') g.push({ id: 'precomp', title: '时间重映射', precomp: true, items: L.precomp.timeRemapOn ? [n('precomp.timeRemap', '源时间', { unit: 's', step: 0.01 })] : [] });
  if (L.type === 'geo') {
    const src = L.geo.source.type;
    if (src === 'primitive') g.push({ id: 'prim', title: '基本体', items: [n('geo.primitive.width', '宽', { min: 1 }), n('geo.primitive.height', '高', { min: 1 }), n('geo.primitive.depth', '深', { min: 1 }), n('geo.primitive.radius', '半径', { min: 1 }), n('geo.primitive.bevel', '倒角', { min: 0 })] });
    g.push({ id: 'extrude', title: '挤出', items: src === 'primitive' ? [] : [n('geo.extrude.depth', '深度', { min: 0 }), n('geo.extrude.bevel', '倒角', { min: 0 })] });
    g.push({ id: 'material', title: '材质', material: true, items: [n('geo.material.baseColor', '基础色'), n('geo.material.metallic', '金属度', { unit: '%', min: 0, max: 100 }), n('geo.material.roughness', '粗糙度', { unit: '%', min: 0, max: 100 }), n('geo.material.emissiveColor', '发光色'), n('geo.material.emissive', '发光强度', { unit: '%', min: 0 }), n('geo.material.opacity', '不透明度', { unit: '%', min: 0, max: 100 }), n('geo.material.texture', '表面纹理', { unit: '%', min: 0, max: 100 }), n('geo.material.heatAmount', '热场调制', { unit: '%', min: 0, max: 100 }), n('geo.material.sideCool', '侧壁降温', { unit: '%', min: 0, max: 100 })] });
    for (const d of L.geo.deformers) {
      const b = `geo.deformers.${d.id}`;
      const items = [];
      if (d.type === 'bend' || d.type === 'twist') items.push(n(`${b}.axis`, '轴向', { options: d.type === 'bend' ? [['x', 'X'], ['y', 'Y']] : [['x', 'X'], ['y', 'Y'], ['z', 'Z']] }), n(`${b}.angle`, '角度', { unit: '°' }), n(`${b}.length`, '作用长度', { min: 1 }));
      if (d.type === 'field') items.push(n(`${b}.mode`, '位移方向', { options: [['field', '场方向'], ['normal', '沿法线'], ['vector', '指定向量']] }), n(`${b}.strength`, '强度'), n(`${b}.vector`, '向量', { dims: 3, step: 0.1 }));
      if (d.type === 'squash') items.push(n(`${b}.amount`, '挤压量', { unit: '%' }), n(`${b}.axis`, '挤压轴', { options: [['x', 'X'], ['y', 'Y'], ['z', 'Z']] }));
      if (d.type === 'noise') items.push(n(`${b}.amount`, '幅度'), n(`${b}.frequency`, '频率'), n(`${b}.evolution`, '演化', { step: 0.05 }));
      g.push({ id: `def.${d.id}`, title: `变形器 · ${DEFORMERS[d.type]}`, deformer: d, items });
    }
  }
  if (L.type === 'field') {
    const f = L.field;
    const items = [n('field.radius', '影响半径', { min: 0 }), n('field.inner', '满强度内径', { unit: '%', min: 0, max: 100 }), n('field.strength', '强度', { unit: '%' })];
    if (f.type === 'noise') items.push(n('field.frequency', '频率'), n('field.evolution', '演化', { step: 0.05 }));
    if (f.type === 'vortex') items.push(n('field.pull', '向心', { step: 0.05 }), n('field.lift', '沿轴', { step: 0.05 }));
    if (f.type === 'falloff') items.push(n('field.vector', '方向向量', { dims: 3, step: 0.1 }));
    g.push({ id: 'field', title: '场', field: true, items });
  }
  if (L.type === 'particles') {
    for (const e of L.particles.emitters) {
      const b = `particles.emitters.${e.id}`;
      const items = [n(`${b}.position`, '位置', { dims: 3 }), n(`${b}.direction`, '方向', { dims: 3, step: 0.1 }), n(`${b}.spread`, '扩散角', { unit: '°', min: 0, max: 180 }), n(`${b}.rate`, '速率', { unit: '/s', min: 0 }), n(`${b}.speed`, '初速度'), n(`${b}.speedVar`, '速度随机', { unit: '%' }), n(`${b}.life`, '寿命', { unit: 's', min: 0.02, step: 0.05 }), n(`${b}.lifeVar`, '寿命随机', { unit: '%' }), n(`${b}.size`, '大小', { min: 0 }), n(`${b}.inheritVelocity`, '继承速度', { unit: '%' })];
      g.push({ id: `em.${e.id}`, title: `发射器 · ${e.name}`, emitter: e, items });
    }
    g.push({ id: 'forces', title: '力场', forces: true, items: [n('particles.gravity', '重力', { dims: 3 }), n('particles.wind', '方向力', { dims: 3 }), n('particles.drag', '阻力', { min: 0, step: 0.05 })] });
    for (const a of L.particles.attractors) g.push({ id: `at.${a.id}`, title: '吸引／排斥点', attractor: a, items: [n(`particles.attractors.${a.id}.position`, '位置', { dims: 3 }), n(`particles.attractors.${a.id}.strength`, '强度（负为排斥）'), n(`particles.attractors.${a.id}.radius`, '范围', { min: 1 })] });
    for (const f of L.particles.fields) {
      const fl = comp.layers.find((x) => x.id === f.layer);
      g.push({ id: `pf.${f.id}`, title: `空间场 · ${fl ? fl.name : '（缺失）'}`, pfield: f, items: [n(`particles.fields.${f.id}.strength`, '作用强度')] });
    }
    g.push({ id: 'collision', title: '碰撞', collision: true, items: [n('particles.collision.restitution', '反弹', { unit: '%', min: 0, max: 100 }), n('particles.collision.friction', '摩擦', { unit: '%', min: 0, max: 100 }), n('particles.collision.hitColor', '撞击色'), n('particles.collision.lifeScale', '撞后寿命', { unit: '%', min: 0 }), n('particles.collision.secondaryCount', '次级数量', { min: 0, max: 12 }), n('particles.collision.secondarySpeed', '次级速度', { unit: '%' }), n('particles.collision.secondaryLife', '次级寿命', { unit: '%' })] });
    g.push({ id: 'look', title: '外观（随寿命）', look: true, items: [n('particles.colorStart', '初生色'), n('particles.colorMid', '中段色'), n('particles.colorEnd', '消亡色'), n('particles.opacityStart', '初生不透明', { unit: '%' }), n('particles.opacityEnd', '消亡不透明', { unit: '%' }), n('particles.sizeEnd', '消亡大小', { unit: '%' }), n('particles.intensity', '亮度', { unit: '%' }), n('particles.streak', '速度拉伸', { step: 0.1 })] });
    g.push({ id: 'trail', title: '拖尾', trail: true, items: [n('particles.trail.length', '长度', { unit: 's', min: 0, max: 0.4, step: 0.01 }), n('particles.trail.width', '宽度', { unit: '%' }), n('particles.trail.color', '颜色'), n('particles.trail.opacity', '不透明度', { unit: '%' })] });
  }
  if (L.type === 'audio') g.push({ id: 'audio', title: `音色 · ${INSTRUMENTS[L.audio.instrument]?.name}`, audio: true, items: [n('audio.gain', '音量', { unit: '%', min: 0, max: 200 }), n('audio.pan', '声像', { min: -100, max: 100 }), n('audio.pitch', '移调（半音）'), n('audio.attack', '起音', { unit: 's', min: 0, step: 0.005 }), n('audio.release', '衰减', { unit: 's', min: 0.02, step: 0.05 }), n('audio.brightness', '明亮度', { min: 0, max: 100 }), n('audio.reverb', '混响', { unit: '%', min: 0, max: 100 })] });
  if (L.pins && L.pins.length) g.push({ id: 'pins', title: '图钉', pins: true, items: L.pins.flatMap((p, i) => [n(`pins.${p.id}.position`, `图钉${i + 1} 位置`, { dims: 2 }), ...(p.type === 'rotate' || p.type === 'scale' ? [n(`pins.${p.id}.rotation`, `图钉${i + 1} 旋转`, { unit: '°' }), n(`pins.${p.id}.scale`, `图钉${i + 1} 缩放`, { unit: '%' })] : [])]) });
  for (const m of L.masks) {
    const b = `masks.${m.id}`;
    g.push({ id: `mask.${m.id}`, title: m.name, mask: m, items: [n(`${b}.path`, '蒙版路径'), n(`${b}.feather`, '羽化', { min: 0 }), n(`${b}.opacity`, '不透明度', { unit: '%', min: 0, max: 100 }), n(`${b}.expansion`, '扩展')] });
  }
  for (const e of L.effects) {
    const def = EFFECTS[e.type];
    g.push({ id: `fx.${e.id}`, title: e.name, effect: e, items: Object.entries(def.params).map(([k, [kind, , label, o]]) => n(`effects.${e.id}.${k}`, label, { ...(o || {}), dims: kind === 'vec2' ? 2 : undefined })) });
  }
  return g;
}

// 带动画的属性（时间轴展开时显示）
export function animatedItems(comp, layer) {
  const out = [];
  for (const g of layerGroups(comp, layer)) for (const it of g.items) {
    const p = resolve(layer, it.path);
    if (p && isAnimated(p)) out.push({ ...it, group: g.id === 'transform' ? '' : g.title });
  }
  return out;
}
export function resolve(obj, path) {
  let cur = obj;
  for (const s of path.split('.')) {
    if (cur == null) return null;
    if (Array.isArray(cur)) cur = cur.find((x) => x && x.id === s) ?? cur[Number(s)];
    else cur = cur[s];
  }
  return isProp(cur) ? cur : null;
}
export function labelFor(comp, ownerId, path) {
  const L = comp.layers.find((l) => l.id === ownerId);
  if (L) {
    for (const g of layerGroups(comp, L)) for (const it of g.items) if (it.path === path) return `${L.name} · ${g.id === 'transform' ? '' : g.title + ' · '}${it.label}`;
    return `${L.name} · ${path}`;
  }
  return path;
}
