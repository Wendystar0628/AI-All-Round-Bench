/* 属性树（供属性面板、时间轴、曲线视图共用）与属性面板 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, A = FM.A, E = FM.E, N = FM.N, D = FM.DOM, T = FM.T;
  const P = FM.Props = {};
  const R = (key, label, prop, kind, extra) => Object.assign({ key: key, label: label, prop: prop, kind: kind || 'num' }, extra || {});
  const S = (key, label, get, set, kind, extra) => Object.assign({ key: key, label: label, get: get, set: set, kind: kind || 'bool' }, extra || {});
  const TYPE_NAMES = { rect: '矩形', ellipse: '椭圆', polygon: '多边形', path: '路径', fill: '填充', stroke: '描边', trim: '修剪路径', repeater: '重复器', merge: '布尔', offset: '偏移路径', transform: '变换', group: '组' };
  P.TYPE_NAMES = TYPE_NAMES;

  function contentRows(id, i, it) {
    const k = (p) => id + '|contents.' + i + '.' + p, pr = it;
    switch (it.type) {
      case 'rect': return [R(k('size'), '尺寸', pr.size, 'vec', { dim: 2 }), R(k('position'), '位置', pr.position, 'vec', { dim: 2 }), R(k('roundness'), '圆角', pr.roundness, 'num', { min: 0 })];
      case 'ellipse': return [R(k('size'), '尺寸', pr.size, 'vec', { dim: 2 }), R(k('position'), '位置', pr.position, 'vec', { dim: 2 })];
      case 'polygon': return [R(k('points'), '边数', pr.points, 'num', { min: 3, max: 64, int: true }), R(k('radius'), '半径', pr.radius, 'num', { min: 0 }), R(k('innerRadius'), '内半径 %', pr.innerRadius, 'num', { min: 0, max: 100 }), R(k('position'), '位置', pr.position, 'vec', { dim: 2 }), R(k('rotation'), '旋转', pr.rotation, 'num')];
      case 'path': return [R(k('path'), '路径', pr.path, 'path')];
      case 'fill': return [R(k('color'), '颜色', pr.color, 'color'), R(k('opacity'), '不透明度', pr.opacity, 'num', { min: 0, max: 100 }), S(k('gradient'), '渐变', () => pr.gradient, (v) => { pr.gradient = v; }, 'enum', { options: [['solid', '纯色'], ['linear', '线性'], ['radial', '径向']] }), R(k('color2'), '颜色 2', pr.color2, 'color'), R(k('start'), '起点', pr.start, 'vec', { dim: 2 }), R(k('end'), '终点', pr.end, 'vec', { dim: 2 }), S(k('rule'), '填充规则', () => pr.rule, (v) => { pr.rule = v; }, 'enum', { options: [['nonzero', '非零环绕'], ['evenodd', '奇偶']] })];
      case 'stroke': return [R(k('color'), '颜色', pr.color, 'color'), R(k('width'), '宽度', pr.width, 'num', { min: 0 }), R(k('opacity'), '不透明度', pr.opacity, 'num', { min: 0, max: 100 }), R(k('dash'), '虚线', pr.dash, 'num', { min: 0 }), R(k('gap'), '间隔', pr.gap, 'num', { min: 0 })];
      case 'trim': return [R(k('start'), '起点 %', pr.start, 'num', { min: 0, max: 100 }), R(k('end'), '终点 %', pr.end, 'num', { min: 0, max: 100 }), R(k('offset'), '偏移 %', pr.offset, 'num'), S(k('mode'), '方式', () => pr.mode, (v) => { pr.mode = v; }, 'enum', { options: [['simultaneous', '同时'], ['sequential', '依次']] })];
      case 'repeater': return [R(k('copies'), '副本数', pr.copies, 'num', { min: 1, max: 200, int: true }), R(k('position'), '位置增量', pr.position, 'vec', { dim: 3 }), R(k('rotation'), '旋转增量', pr.rotation, 'num'), R(k('scale'), '缩放增量 %', pr.scale, 'vec', { dim: 3 }), R(k('anchor'), '锚点', pr.anchor, 'vec', { dim: 2 }), R(k('opacity'), '不透明度', pr.opacity, 'num', { min: 0, max: 100 })];
      case 'merge': return [S(k('mode'), '运算', () => pr.mode, (v) => { pr.mode = v; }, 'enum', { options: [['union', '并集'], ['difference', '差集'], ['intersection', '交集']] })];
      case 'offset': return [R(k('amount'), '偏移量', pr.amount, 'num')];
      case 'transform': case 'group': return [R(k('position'), '位置', pr.position, 'vec', { dim: 2 }), R(k('rotation'), '旋转', pr.rotation, 'num'), R(k('scale'), '缩放 %', pr.scale, 'vec', { dim: 2 }), R(k('anchor'), '锚点', pr.anchor, 'vec', { dim: 2 }), R(k('opacity'), '不透明度', pr.opacity, 'num', { min: 0, max: 100 })];
    }
    return [];
  }
  function contentGroups(id, items, prefix, depth) {
    const out = [];
    items.forEach((it, i) => {
      const g = { key: id + '|' + prefix + i, label: it.name + ' · ' + TYPE_NAMES[it.type], rows: contentRows(id, i, it), groups: [], itemIndex: i, item: it, btns: depth === 0 ? ['up', 'down', 'del'] : [] };
      if (it.type === 'group') g.groups = contentGroups(id, it.items || [], prefix + i + '.items.', depth + 1);
      out.push(g);
    });
    return out;
  }
  function nodeRows(id, node) {
    const def = N.TYPES[node.type], rows = [];
    for (const k in def.params) {
      const pd = def.params[k], prop = node.params[k], key = id + '|nodes.' + node.id + '.' + k;
      if (pd.type === 'num') rows.push(R(key, pd.label, prop, 'num', { min: pd.min, max: pd.max, step: pd.step, int: pd.int }));
      else if (pd.type === 'vec') rows.push(R(key, pd.label, prop, 'vec', { dim: 3 }));
      else if (pd.type === 'color') rows.push(R(key, pd.label, prop, 'color'));
      else if (pd.type === 'enum') rows.push(S(key, pd.label, () => prop.value, (v) => { prop.value = v; }, 'enum', { options: pd.options }));
      else if (pd.type === 'bool') rows.push(S(key, pd.label, () => !!prop.value, (v) => { prop.value = v; }, 'bool'));
      else if (pd.type === 'string') rows.push(S(key, pd.label, () => prop.value, (v) => { prop.value = v; }, 'string'));
      else if (pd.type === 'layer') rows.push(S(key, pd.label, () => prop.value, (v) => { prop.value = v; }, 'layer', { filter: 'geometry' }));
      else if (pd.type === 'field') rows.push(S(key, pd.label, () => prop.value, (v) => { prop.value = v; }, 'field'));
      else if (pd.type === 'pins') rows.push(S(key, pd.label, () => prop.value, (v) => { prop.value = v; }, 'pins', { node: node }));
      else if (pd.type === 'path') rows.push(R(key, pd.label, prop, 'path'));
    }
    return rows;
  }
  P.nodeRows = nodeRows;

  // 图层的属性树
  P.tree = function (comp, layer) {
    const g = [], id = layer.id, three = !!layer.threeD, Tt = layer.transform;
    const G = (key, label, rows, groups, extra) => g.push(Object.assign({ key: id + '|' + key, label: label, rows: rows || [], groups: groups || [] }, extra || {}));
    G('transform', '变换', [
      R(id + '|transform.anchor', '锚点', Tt.anchor, 'vec', { dim: three ? 3 : 2 }),
      R(id + '|transform.position', '位置', Tt.position, 'vec', { dim: three ? 3 : 2 }),
      R(id + '|transform.scale', '缩放 %', Tt.scale, 'vec', { dim: three ? 3 : 2 }),
      R(id + '|transform.rotation', '旋转', Tt.rotation, 'vec', { comps: three ? [0, 1, 2] : [2] }),
      R(id + '|transform.opacity', '不透明度', Tt.opacity, 'num', { min: 0, max: 100 }),
    ]);
    const layers = comp.layers.filter((l) => l.id !== id).map((l) => [l.id, l.name]);
    switch (layer.type) {
      case 'camera':
        G('camera', '摄像机', [R(id + '|transform.target', '目标点', Tt.target, 'vec', { dim: 3 }), R(id + '|fov', '视角', layer.fov, 'num', { min: 1, max: 170 }), R(id + '|focusDistance', '对焦距离', layer.focusDistance, 'num', { min: 1 }), R(id + '|aperture', '光圈', layer.aperture, 'num', { min: 0, max: 5, step: 0.01 })]);
        break;
      case 'light':
        G('light', '灯光', [
          S(id + '|light.type', '类型', () => layer.light.type, (v) => { layer.light.type = v; }, 'enum', { options: [['point', '点光源'], ['directional', '平行光']] }),
          R(id + '|light.color', '颜色', layer.light.color, 'color'), R(id + '|light.intensity', '强度', layer.light.intensity, 'num', { min: 0, max: 2000 }),
          S(id + '|light.castShadow', '投射阴影', () => !!layer.light.castShadow, (v) => { layer.light.castShadow = v; }, 'bool'),
          R(id + '|direction', '方向', layer.direction, 'vec', { dim: 3 }),
        ]);
        break;
      case 'text': {
        const tx = layer.text, k = (p) => id + '|text.' + p;
        G('text', '文字', [
          S(k('content'), '内容', () => tx.content, (v) => { tx.content = v; }, 'text'),
          S(k('font'), '字体', () => tx.font, (v) => { tx.font = v; }, 'enum', { options: T.FONTS.map((f) => [f.id, f.name + '（' + f.range + '）']) }),
          S(k('weight'), '字重', () => tx.weight, (v) => { tx.weight = +v; }, 'enum', { options: [[400, '常规'], [700, '粗体']] }),
          S(k('align'), '对齐', () => tx.align, (v) => { tx.align = v; }, 'enum', { options: [['left', '左对齐'], ['center', '居中'], ['right', '右对齐']] }),
          R(k('size'), '字号', tx.size, 'num', { min: 1 }), R(k('leading'), '行距', tx.leading, 'num', { min: 0.1, step: 0.01 }), R(k('tracking'), '字距', tx.tracking, 'num'),
          R(k('fill'), '填充', tx.fill, 'color'), R(k('strokeWidth'), '描边宽度', tx.strokeWidth, 'num', { min: 0 }), R(k('strokeColor'), '描边颜色', tx.strokeColor, 'color'),
        ]);
        G('writeOn', '书写', [
          S(id + '|writeOn.enabled', '启用', () => !!layer.writeOn.enabled, (v) => { layer.writeOn.enabled = v; }, 'bool'),
          S(id + '|writeOn.mode', '方式', () => layer.writeOn.mode, (v) => { layer.writeOn.mode = v; }, 'enum', { options: [['stroke', '按笔画'], ['outline', '按轮廓']] }),
          R(id + '|writeOn.progress', '进度', layer.writeOn.progress, 'num', { min: 0, max: 1, step: 0.001 }),
        ]);
        const ag = [];
        (layer.animators || []).forEach((an, i) => {
          const kk = (p) => id + '|animators.' + i + '.' + p, s = an.selector, pr = an.props;
          ag.push({ key: id + '|animators.' + i, label: '动画器 ' + (i + 1), rows: [
            S(kk('enabled'), '启用', () => an.enabled !== false, (v) => { an.enabled = v; }, 'bool'),
            S(kk('mode'), '选择范围', () => s.mode, (v) => { s.mode = v; }, 'enum', { options: [['char', '按字'], ['word', '按词'], ['line', '按行'], ['stroke', '按笔画']] }),
            R(kk('start'), '起点 %', s.start, 'num', { min: 0, max: 100 }), R(kk('end'), '终点 %', s.end, 'num', { min: 0, max: 100 }), R(kk('offset'), '偏移 %', s.offset, 'num'), R(kk('softness'), '软边 %', s.softness, 'num', { min: 0, max: 100 }),
            R(kk('position'), '位置', pr.position, 'vec', { dim: 3 }), R(kk('rotation'), '旋转', pr.rotation, 'num'), R(kk('scale'), '缩放 %', pr.scale, 'vec', { dim: 2 }), R(kk('opacity'), '不透明度', pr.opacity, 'num', { min: 0, max: 100 }),
          ], groups: [], btns: ['del'], itemIndex: i, animIndex: i });
        });
        G('animators', '文字动画器', [], ag, { btns: ['addAnimator'] });
        break;
      }
      case 'shape': {
        const cg = contentGroups(id, layer.contents || [], 'contents.', 0);
        G('contents', '内容', [], cg, { btns: ['addContent'] });
        break;
      }
      case 'geometry': {
        const m = layer.material, k = (p) => id + '|material.' + p;
        G('material', '材质', [R(k('baseColor'), '基础色', m.baseColor, 'color'), R(k('metalness'), '金属度', m.metalness, 'num', { min: 0, max: 1, step: 0.01 }), R(k('roughness'), '粗糙度', m.roughness, 'num', { min: 0, max: 1, step: 0.01 }), R(k('emissiveColor'), '发光色', m.emissiveColor, 'color'), R(k('emissive'), '发光强度', m.emissive, 'num', { min: 0, max: 50, step: 0.01 }), R(k('opacity'), '不透明度', m.opacity, 'num', { min: 0, max: 100 })]);
        G('shadow', '阴影', [S(id + '|castShadow', '投射阴影', () => !!layer.castShadow, (v) => { layer.castShadow = v; }, 'bool'), S(id + '|receiveShadow', '接收阴影', () => !!layer.receiveShadow, (v) => { layer.receiveShadow = v; }, 'bool')]);
        const ng = comp.nodeGraph.nodes.filter((n) => !N.TYPES[n.type].hidden).map((n) => ({ key: id + '|node.' + n.id, label: '节点 · ' + n.name + '（' + N.TYPES[n.type].name + '）', rows: nodeRows(id, n), groups: [], node: n, btns: ['delNode'] }));
        G('nodes', '程序节点', [], ng, { btns: ['gotoNodes'] });
        break;
      }
      case 'particles': {
        const p = layer.particles, eg = [];
        p.emitters.forEach((em, i) => {
          const k = (q) => id + '|particles.emitters.' + i + '.' + q;
          eg.push({ key: id + '|emitter.' + i, label: '发射器 · ' + em.name, rows: [
            S(k('enabled'), '启用', () => em.enabled !== false, (v) => { em.enabled = v; }, 'bool'),
            S(k('source.type'), '发射源', () => em.source.type, (v) => { em.source.type = v; }, 'enum', { options: [['point', '点'], ['path', '曲线'], ['geo', '几何表面']] }),
            S(k('source.nodeId'), '几何节点', () => em.source.nodeId, (v) => { em.source.nodeId = v; }, 'node'),
            R(k('source.position'), '点位置', em.source.position, 'vec', { dim: 3 }), R(k('source.radius'), '点半径', em.source.radius, 'num', { min: 0 }),
            R(k('rate'), '速率（个/秒）', em.rate, 'num', { min: 0 }), R(k('startTime'), '开始时间', em.startTime, 'num', { min: 0 }), R(k('endTime'), '结束时间', em.endTime, 'num', { min: 0 }),
            R(k('life'), '寿命', em.life, 'num', { min: 0.01, step: 0.01 }), R(k('lifeRandom'), '寿命随机', em.lifeRandom, 'num', { min: 0, max: 1, step: 0.01 }),
            R(k('speed'), '初速度', em.speed, 'num'), R(k('speedRandom'), '速度随机', em.speedRandom, 'num', { min: 0, step: 0.01 }), R(k('spread'), '扩散角', em.spread, 'num', { min: 0, max: 180 }),
            R(k('direction'), '方向', em.direction, 'vec', { dim: 3 }), R(k('inherit'), '继承发射器速度', em.inherit, 'num', { min: 0, step: 0.01 }), R(k('drag'), '阻力', em.drag, 'num', { min: 0, step: 0.01 }),
            R(k('sizeStart'), '起始大小', em.sizeStart, 'num', { min: 0 }), R(k('sizeEnd'), '结束大小', em.sizeEnd, 'num', { min: 0 }), R(k('seed'), '随机种子', em.seed, 'num', { int: true }),
            R(k('colorStart'), '起始颜色', em.colorStart, 'color'), R(k('colorMid'), '中间颜色', em.colorMid, 'color'), R(k('colorEnd'), '结束颜色', em.colorEnd, 'color'),
            R(k('opacityStart'), '起始不透明度', em.opacityStart, 'num', { min: 0, max: 1, step: 0.01 }), R(k('opacityEnd'), '结束不透明度', em.opacityEnd, 'num', { min: 0, max: 1, step: 0.01 }),
            S(k('region.enabled'), '限制发射区域', () => !!(em.region && em.region.enabled), (v) => { em.region.enabled = v; }, 'bool'),
            R(k('region.center'), '区域中心', em.region.center, 'vec', { dim: 3 }), R(k('region.radius'), '区域半径', em.region.radius, 'num', { min: 0 }),
          ], groups: [], btns: ['del'], emitterIndex: i });
        });
        G('emitters', '发射器', [], eg, { btns: ['addEmitter'] });
        const fr = [R(id + '|particles.gravity', '重力', p.gravity, 'vec', { dim: 3 }), R(id + '|particles.wind', '方向力', p.wind, 'vec', { dim: 3 })];
        const atg = [];
        (p.attractors || []).forEach((a, i) => {
          const k = (q) => id + '|particles.attractors.' + i + '.' + q;
          atg.push({ key: id + '|attractor.' + i, label: '吸引/排斥 · ' + (a.name || i + 1), rows: [R(k('position'), '位置', a.position, 'vec', { dim: 3 }), R(k('strength'), '强度（负=排斥）', a.strength, 'num'), R(k('radius'), '范围', a.radius, 'num', { min: 1 })], groups: [], btns: ['del'], attractorIndex: i });
        });
        comp.fields.forEach((f) => fr.push(S(id + '|field.' + f.id, '场 · ' + f.name, () => (p.fields || []).indexOf(f.id) >= 0, (v) => { p.fields = p.fields || []; const i = p.fields.indexOf(f.id); if (v && i < 0) p.fields.push(f.id); if (!v && i >= 0) p.fields.splice(i, 1); }, 'bool')));
        G('forces', '力与场', fr, atg, { btns: ['addAttractor'] });
        const cg = [];
        (p.colliders || []).forEach((c, i) => {
          const k = (q) => id + '|particles.colliders.' + i + '.' + q;
          cg.push({ key: id + '|collider.' + i, label: '碰撞体 · ' + c.name, rows: [
            S(k('nodeId'), '几何节点', () => c.nodeId, (v) => { c.nodeId = v; }, 'node'),
            R(k('bounce'), '弹性', c.bounce, 'num', { min: 0, max: 1.5, step: 0.01 }), R(k('friction'), '摩擦', c.friction, 'num', { min: 0, max: 1, step: 0.01 }),
            R(k('hitColor'), '碰撞颜色', c.hitColor, 'color'), R(k('hitColorMix'), '颜色混合', c.hitColorMix, 'num', { min: 0, max: 1, step: 0.01 }), R(k('hitLife'), '寿命系数', c.hitLife, 'num', { min: 0, max: 1, step: 0.01 }),
            S(k('secondary.enabled'), '次级发射', () => !!(c.secondary && c.secondary.enabled), (v) => { c.secondary.enabled = v; }, 'bool'),
            R(k('secondary.count'), '次级数量', c.secondary.count, 'num', { min: 0, int: true }), R(k('secondary.speed'), '次级速度', c.secondary.speed, 'num'), R(k('secondary.life'), '次级寿命', c.secondary.life, 'num', { min: 0.01, step: 0.01 }), R(k('secondary.size'), '次级大小', c.secondary.size, 'num', { min: 0, step: 0.01 }),
          ], groups: [], btns: ['del'], colliderIndex: i });
        });
        G('colliders', '碰撞', [], cg, { btns: ['addCollider'] });
        G('trail', '拖尾', [
          S(id + '|particles.trail.enabled', '启用', () => !!(p.trail && p.trail.enabled), (v) => { p.trail.enabled = v; }, 'bool'),
          R(id + '|particles.trail.length', '长度（秒）', p.trail.length, 'num', { min: 0, max: 2, step: 0.01 }), R(id + '|particles.trail.width', '宽度', p.trail.width, 'num', { min: 0, step: 0.01 }),
          R(id + '|particles.trail.color', '颜色', p.trail.color, 'color'), R(id + '|particles.trail.fade', '消退', p.trail.fade, 'num', { min: 0, max: 1, step: 0.01 }),
        ]);
        break;
      }
      case 'tone': {
        const t = layer.tone, k = (q) => id + '|tone.' + q;
        G('tone', '音色', [
          S(k('preset'), '音色', () => t.preset, (v) => { t.preset = v; }, 'enum', { options: (FM.Tone ? FM.Tone.PRESETS : []).map((p) => [p.id, p.name]) }),
          S(k('wave'), '波形', () => t.wave, (v) => { t.wave = v; }, 'enum', { options: [['sine', '正弦'], ['triangle', '三角'], ['square', '方波'], ['saw', '锯齿'], ['noise', '噪声']] }),
          R(k('gain'), '音量', t.gain, 'num', { min: 0, max: 2, step: 0.01 }), R(k('pan'), '声像', t.pan, 'num', { min: -1, max: 1, step: 0.01 }),
          R(k('attack'), '起音', t.attack, 'num', { min: 0, step: 0.001 }), R(k('decay'), '衰减', t.decay, 'num', { min: 0, step: 0.01 }), R(k('sustain'), '保持', t.sustain, 'num', { min: 0, max: 1, step: 0.01 }), R(k('release'), '释音', t.release, 'num', { min: 0, step: 0.01 }),
          R(k('cutoff'), '滤波截止', t.cutoff, 'num', { min: 20, max: 20000 }), R(k('detune'), '失谐', t.detune, 'num', { min: -100, max: 100 }), R(k('vibrato'), '颤音', t.vibrato, 'num', { min: 0, max: 1, step: 0.01 }),
          S(id + '|tone.notes', '音符', () => t.notes, (v) => { t.notes = v; }, 'notes'),
        ]);
        break;
      }
      case 'precomp':
        G('precomp', '预合成', [
          S(id + '|compId', '合成', () => layer.compId, (v) => { layer.compId = v; }, 'enum', { options: App.project.comps.map((c) => [c.id, c.name]) }),
          S(id + '|startTime', '起始时间', () => layer.startTime || 0, (v) => { layer.startTime = +v; }, 'num'),
          S(id + '|remapEnabled', '时间重映射', () => !!layer.remapEnabled, (v) => { layer.remapEnabled = v; }, 'bool'),
          R(id + '|timeRemap', '重映射时间', layer.timeRemap, 'num', { min: 0 }),
        ]);
        break;
    }
    const mg = [];
    (layer.masks || []).forEach((mk, i) => {
      const k = (q) => id + '|masks.' + i + '.' + q, rows = [
        S(k('enabled'), '启用', () => mk.enabled !== false, (v) => { mk.enabled = v; }, 'bool'),
        S(k('shape'), '形状', () => mk.shape, (v) => { mk.shape = v; }, 'enum', { options: [['rect', '矩形'], ['ellipse', '椭圆'], ['path', '路径']] }),
      ];
      if (mk.shape === 'rect' || mk.shape === 'ellipse') { rows.push(R(k('center'), '中心', mk.center, 'vec', { dim: 2 }), R(k('size'), '尺寸', mk.size, 'vec', { dim: 2 })); if (mk.shape === 'rect') rows.push(R(k('roundness'), '圆角', mk.roundness, 'num', { min: 0 })); }
      rows.push(R(k('path'), '路径', mk.path, 'path'), R(k('feather'), '羽化', mk.feather, 'num', { min: 0 }), R(k('opacity'), '不透明度', mk.opacity, 'num', { min: 0, max: 100 }), S(k('inverted'), '反转', () => !!mk.inverted, (v) => { mk.inverted = v; }, 'bool'));
      mg.push({ key: id + '|masks.' + i, label: '蒙版 · ' + mk.name, rows: rows, groups: [], btns: ['del'], maskIndex: i });
    });
    G('masks', '蒙版', [], mg, { btns: ['addMask'] });
    const fg = [];
    (layer.effects || []).forEach((fx, i) => {
      const def = M.EFFECT_DEFS[fx.type], rows = [S(id + '|effects.' + i + '.enabled', '启用', () => fx.enabled !== false, (v) => { fx.enabled = v; }, 'bool')];
      for (const q in def.params) {
        const d = def.params[q], key = id + '|effects.' + i + '.' + q;
        if (d[1] === null) rows.push(R(key, d[3], fx.params[q], 'color'));
        else rows.push(R(key, d[3], fx.params[q], 'num', { min: d[1], max: d[2], step: (d[2] - d[1]) > 20 ? 1 : 0.01 }));
      }
      fg.push({ key: id + '|effects.' + i, label: fx.name, rows: rows, groups: [], btns: ['up', 'down', 'del'], fxIndex: i });
    });
    G('effects', '效果', [], fg, { btns: ['addEffect'] });
    G('layer', '图层', [
      S(id + '|blend', '混合模式', () => layer.blend, (v) => { layer.blend = v; }, 'enum', { options: M.BLEND_MODES }),
      S(id + '|matte.mode', '轨道遮罩', () => layer.trackMatte.mode, (v) => { layer.trackMatte.mode = v; }, 'enum', { options: M.MATTE_MODES }),
      S(id + '|matte.layerId', '遮罩图层', () => layer.trackMatte.layerId, (v) => { layer.trackMatte.layerId = v; }, 'layer', { options: [['none', '（无）']].concat(layers) }),
      S(id + '|parentId', '父级', () => layer.parentId, (v) => { App.setParent(layer, v); }, 'layer', { options: [['none', '（无）']].concat(layers), noRefresh: true }),
      S(id + '|inPoint', '入点', () => layer.inPoint || 0, (v) => { layer.inPoint = +v; }, 'num'),
      S(id + '|outPoint', '出点', () => (layer.outPoint === null ? comp.duration : layer.outPoint), (v) => { layer.outPoint = +v; }, 'num'),
      S(id + '|threeD', '三维图层', () => !!layer.threeD, (v) => { layer.threeD = v; }, 'bool'),
      S(id + '|motionBlur', '运动模糊', () => !!layer.motionBlur, (v) => { layer.motionBlur = v; }, 'bool'),
      S(id + '|label', '标签颜色', () => layer.label, (v) => { layer.label = v; }, 'label'),
    ]);
    return g;
  };

  // 展平：所有带属性的行
  P.flatRows = function (comp, layer) {
    const out = [];
    const walk = (gs) => gs.forEach((g) => { g.rows.forEach((r) => { if (r.prop) out.push(r); }); walk(g.groups); });
    walk(P.tree(comp, layer));
    return out;
  };
  P.resolve = function (comp, key) {
    const i = key.indexOf('|'), lid = key.slice(0, i), path = key.slice(i + 1).split('.');
    const layer = M.layerById(comp, lid);
    if (!layer) return null;
    let obj = layer;
    for (let k = 0; k < path.length; k++) {
      const seg = path[k];
      if (seg === 'nodes') { obj = comp.nodeGraph.nodes.find((n) => n.id === path[++k]); }
      else if (obj === null || obj === undefined) return null;
      else obj = obj[seg];
    }
    return M.isProp(obj) ? { layer: layer, prop: obj } : null;
  };
  P.rowValue = function (ctx, layer, row) {
    if (row.prop) { try { return E.propValueSafe(ctx, layer, row.prop); } catch (e) { return row.prop.value; } }
    return row.get();
  };

  // ---------------- 面板 ----------------
  function fmtNum(v, row) { return U.fmt(v, row && row.step && row.step < 0.1 ? 3 : (row && row.int ? 0 : 2)); }
  function numField(parent, opt, get, set) {
    const inp = D.add(parent, 'input', 'num');
    inp.type = 'text'; inp.spellcheck = false;
    inp._get = get; inp._set = set; inp._opt = opt || {};
    inp.value = fmtNum(get(), opt);
    let drag = null;
    D.on(inp, 'mousedown', (e) => {
      if (document.activeElement === inp || e.button !== 0) return;
      e.preventDefault();
      drag = { x: e.clientX, v: get(), moved: false };
      App.begin();
      const mv = (ev) => {
        if (!drag) return;
        const dx = ev.clientX - drag.x;
        if (!drag.moved && Math.abs(dx) < 3) return;
        drag.moved = true;
        const st = (opt.step || (Math.abs(drag.v) < 3 && opt.max !== undefined && opt.max <= 5 ? 0.01 : 1)) * (ev.shiftKey ? 0.1 : ev.altKey ? 10 : 1);
        let v = drag.v + dx * st;
        if (opt.min !== undefined) v = Math.max(opt.min, v);
        if (opt.max !== undefined) v = Math.min(opt.max, v);
        if (opt.int) v = Math.round(v);
        set(v); inp.value = fmtNum(v, opt);
        App.changed('value');
      };
      const up = () => {
        window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', up, true);
        if (!drag) return;
        if (drag.moved) { App.end(); } else { inp.focus(); inp.select(); }
        drag = null;
      };
      window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true);
    });
    D.on(inp, 'keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { inp.blur(); }
      else if (e.key === 'Escape') { inp.value = fmtNum(get(), opt); inp.blur(); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { const st = (opt.step || 1) * (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1); let v = get() + st; if (opt.min !== undefined) v = Math.max(opt.min, v); if (opt.max !== undefined) v = Math.min(opt.max, v); App.begin(); set(v); App.end(); inp.value = fmtNum(v, opt); e.preventDefault(); }
    });
    D.on(inp, 'focus', () => { App.begin(); inp._typing = true; });
    D.on(inp, 'blur', () => {
      inp._typing = false;
      const v = parseFloat(inp.value);
      if (isFinite(v) && v !== get()) { let vv = v; if (opt.min !== undefined) vv = Math.max(opt.min, vv); if (opt.max !== undefined) vv = Math.min(opt.max, vv); set(opt.int ? Math.round(vv) : vv); App.changed('value'); }
      inp.value = fmtNum(get(), opt);
      App.end();
    });
    return inp;
  }
  P.numField = numField;

  function buildValue(val, comp, layer, row, refresh) {
    const setProp = (v) => { A.setValue(row.prop, App.time, v); };
    const setStatic = (v) => { row.set(v); if (!row.noRefresh) refresh(); };
    switch (row.kind) {
      case 'num': numField(val, row, () => P.rowValue(App.ctx(), layer, row), (v) => { setProp(v); App.changed('value'); }); break;
      case 'vec': {
        const comps = row.comps || [0, 1, 2].slice(0, row.dim || 3);
        comps.forEach((ci) => {
          numField(val, Object.assign({}, row, { min: undefined, max: undefined }), () => { const v = P.rowValue(App.ctx(), layer, row); return v[ci] || 0; }, (v) => { const cur = U.clone(P.rowValue(App.ctx(), layer, row)); cur[ci] = v; setProp(cur); App.changed('value'); });
        });
        break;
      }
      case 'color': {
        const sw = D.add(val, 'input', 'colsw'); sw.type = 'color';
        const ai = numField(val, { min: 0, max: 1, step: 0.01 }, () => { const v = P.rowValue(App.ctx(), layer, row); return v[3] === undefined ? 1 : v[3]; }, (v) => { const cur = U.clone(P.rowValue(App.ctx(), layer, row)); cur[3] = v; setProp(cur); App.changed('value'); });
        ai.classList.add('alpha');
        const upd = () => { const v = P.rowValue(App.ctx(), layer, row); sw.value = U.rgb2hex(v); };
        upd(); sw._upd = upd;
        D.on(sw, 'input', () => { const cur = U.clone(P.rowValue(App.ctx(), layer, row)); const c = U.hex2rgb(sw.value); cur[0] = c[0]; cur[1] = c[1]; cur[2] = c[2]; setProp(cur); App.changed('value'); });
        D.on(sw, 'focus', () => App.begin()); D.on(sw, 'change', () => App.end());
        break;
      }
      case 'enum': {
        const sel = D.add(val, 'select', 'sel');
        (row.options || []).forEach((o) => { const op = D.add(sel, 'option', null, o[1]); op.value = o[0]; });
        sel.value = String(P.rowValue(App.ctx(), layer, row));
        sel._upd = () => { sel.value = String(P.rowValue(App.ctx(), layer, row)); };
        D.on(sel, 'change', () => { App.begin(); let v = sel.value; const o = (row.options || []).find((x) => String(x[0]) === v); if (o && typeof o[0] === 'number') v = +v; setStatic(v); App.changed(); App.end(); });
        break;
      }
      case 'bool': {
        const cb = D.add(val, 'input', 'chk'); cb.type = 'checkbox';
        cb.checked = !!P.rowValue(App.ctx(), layer, row);
        cb._upd = () => { cb.checked = !!P.rowValue(App.ctx(), layer, row); };
        D.on(cb, 'change', () => { App.begin(); setStatic(cb.checked); App.changed(); App.end(); });
        break;
      }
      case 'string': {
        const inp = D.add(val, 'input', 'txt'); inp.type = 'text'; inp.spellcheck = false;
        inp.value = P.rowValue(App.ctx(), layer, row);
        D.on(inp, 'keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') inp.blur(); });
        D.on(inp, 'focus', () => App.begin());
        D.on(inp, 'blur', () => { setStatic(inp.value); App.changed(); App.end(); });
        break;
      }
      case 'text': {
        const ta = D.add(val, 'textarea', 'txtarea'); ta.rows = 2; ta.spellcheck = false;
        ta.value = P.rowValue(App.ctx(), layer, row);
        D.on(ta, 'keydown', (e) => { e.stopPropagation(); });
        D.on(ta, 'focus', () => App.begin());
        D.on(ta, 'blur', () => { setStatic(ta.value); App.changed(); App.end(); });
        break;
      }
      case 'layer': case 'field': case 'node': {
        const sel = D.add(val, 'select', 'sel');
        const opts = row.kind === 'layer' ? (row.options || [['none', '（无）']]) : row.kind === 'field' ? comp.fields.map((f) => [f.id, f.name]) : comp.nodeGraph.nodes.filter((n) => !N.TYPES[n.type].consumer).map((n) => [n.id, n.name + '（' + N.TYPES[n.type].name + '）']);
        opts.forEach((o) => { const op = D.add(sel, 'option', null, o[1]); op.value = o[0]; });
        const cur = P.rowValue(App.ctx(), layer, row);
        sel.value = cur === null || cur === undefined || cur === '' ? (row.kind === 'layer' ? 'none' : '') : String(cur);
        if (sel.selectedIndex < 0 && row.kind !== 'layer') { const op = D.add(sel, 'option', null, '（未设置）'); op.value = ''; sel.value = ''; }
        D.on(sel, 'change', () => { App.begin(); let v = sel.value; if (row.kind === 'layer' && v === 'none') v = null; if (row.kind === 'node' && v === '') v = null; setStatic(v); App.changed(); App.end(); });
        break;
      }
      case 'label': {
        const sw = D.add(val, 'input', 'colsw'); sw.type = 'color'; sw.value = P.rowValue(App.ctx(), layer, row);
        D.on(sw, 'input', () => { setStatic(sw.value); App.changed('value'); });
        break;
      }
      case 'path': {
        const b = D.add(val, 'button', 'btn mini', '编辑路径');
        D.on(b, 'click', () => App.editPath(layer, row.key));
        const info = D.add(val, 'span', 'hint');
        const upd = () => { const p = P.rowValue(App.ctx(), layer, row); info.textContent = p && p.contours ? p.contours.length + ' 条轮廓' : ''; };
        upd(); b._upd = upd;
        break;
      }
      case 'notes': P.buildNotes(val, layer, row, refresh); break;
      case 'pins': P.buildPins(val, comp, layer, row, refresh); break;
    }
  }

  P.buildNotes = function (val, layer, row, refresh) {
    D.clear(val);
    const notes = row.get() || [];
    const list = D.add(val, 'div', 'notes');
    notes.forEach((n, i) => {
      const r = D.add(list, 'div', 'note-row');
      [['t', '时间'], ['d', '时值'], ['p', '音高'], ['v', '力度']].forEach((f) => {
        D.add(r, 'span', 'nl', f[1]);
        numField(r, { step: f[0] === 'v' ? 0.01 : (f[0] === 'd' ? 0.01 : 1), min: f[0] === 'v' ? 0 : undefined, max: f[0] === 'v' ? 1 : undefined }, () => n[f[0]], (v) => { n[f[0]] = v; App.changed('value'); });
      });
      const del = D.btn(r, 'trash', '删除音符');
      D.on(del, 'click', () => { App.begin(); notes.splice(i, 1); App.changed(); App.end(); });
    });
    const add = D.add(val, 'button', 'btn mini', '＋ 在播放头处添加音符');
    D.on(add, 'click', () => { App.begin(); notes.push({ t: +App.time.toFixed(3), d: 0.5, p: 60, v: 0.7 }); notes.sort((a, b) => a.t - b.t); App.changed(); App.end(); });
  };
  P.buildPins = function (val, comp, layer, row, refresh) {
    D.clear(val);
    const node = row.node, pins = node.params.pins.value || [];
    const list = D.add(val, 'div', 'pins');
    pins.forEach((pin, i) => {
      const r = D.add(list, 'div', 'pin-row');
      const nm = D.add(r, 'input', 'txt pinname'); nm.value = pin.name;
      D.on(nm, 'keydown', (e) => e.stopPropagation());
      D.on(nm, 'change', () => { pin.name = nm.value; App.changed('value'); });
      const sel = D.add(r, 'select', 'sel');
      [['position', '位置'], ['rotation', '旋转'], ['scale', '缩放']].forEach((o) => { const op = D.add(sel, 'option', null, o[1]); op.value = o[0]; });
      sel.value = pin.type || 'position';
      D.on(sel, 'change', () => { App.begin(); pin.type = sel.value; App.changed(); App.end(); });
      D.add(r, 'span', 'nl', '位置');
      [0, 1, 2].forEach((ci) => numField(r, {}, () => { try { return E.propValueSafe(App.ctx(), node, pin.position)[ci]; } catch (e) { return pin.position.value[ci]; } }, (v) => { const cur = U.clone(E.propValueSafe(App.ctx(), node, pin.position)); cur[ci] = v; A.setValue(pin.position, App.time, cur); App.changed('value'); }));
      D.add(r, 'span', 'nl', '半径');
      numField(r, { min: 1 }, () => E.propValueSafe(App.ctx(), node, pin.radius), (v) => { A.setValue(pin.radius, App.time, v); App.changed('value'); });
      D.add(r, 'span', 'nl', '强度');
      numField(r, { step: 0.01 }, () => E.propValueSafe(App.ctx(), node, pin.strength), (v) => { A.setValue(pin.strength, App.time, v); App.changed('value'); });
      if (pin.type === 'rotation') { D.add(r, 'span', 'nl', '角度'); numField(r, {}, () => E.propValueSafe(App.ctx(), node, pin.rotation), (v) => { A.setValue(pin.rotation, App.time, v); App.changed('value'); }); }
      else if (pin.type === 'scale') { D.add(r, 'span', 'nl', '缩放%'); numField(r, {}, () => E.propValueSafe(App.ctx(), node, pin.scale), (v) => { A.setValue(pin.scale, App.time, v); App.changed('value'); }); }
      else { D.add(r, 'span', 'nl', '鼓包'); numField(r, { step: 0.01 }, () => E.propValueSafe(App.ctx(), node, pin.bulge), (v) => { A.setValue(pin.bulge, App.time, v); App.changed('value'); }); }
      const del = D.btn(r, 'trash', '删除图钉');
      D.on(del, 'click', () => { App.begin(); pins.splice(i, 1); App.changed(); App.end(); });
    });
    const add = D.add(val, 'button', 'btn mini', '＋ 添加图钉（用图钉工具点击几何体可自动吸附）');
    D.on(add, 'click', () => { App.begin(); pins.push(N.pin('图钉 ' + (pins.length + 1))); App.changed(); App.end(); });
  };

  function groupButtons(parent, comp, layer, g, refresh) {
    (g.btns || []).forEach((b) => {
      let el;
      if (b === 'up' || b === 'down') { el = D.btn(parent, b, b === 'up' ? '上移' : '下移', 'mini'); D.on(el, 'click', () => App.moveItem(layer, g, b === 'up' ? -1 : 1)); }
      else if (b === 'del') { el = D.btn(parent, 'trash', '删除', 'mini'); D.on(el, 'click', () => App.removeItem(layer, g)); }
      else if (b === 'addEffect') { el = D.add(parent, 'button', 'btn mini', '＋ 效果'); D.on(el, 'click', (e) => { const r = e.target.getBoundingClientRect(); D.menu(Object.keys(M.EFFECT_DEFS).map((k) => ({ label: M.EFFECT_DEFS[k].name, fn: () => App.addEffect(layer, k) })), r.left, r.bottom); }); }
      else if (b === 'addMask') { el = D.add(parent, 'button', 'btn mini', '＋ 蒙版'); D.on(el, 'click', (e) => { const r = e.target.getBoundingClientRect(); D.menu([['rect', '矩形蒙版'], ['ellipse', '椭圆蒙版'], ['path', '路径蒙版']].map((o) => ({ label: o[1], fn: () => App.addMask(layer, o[0]) })), r.left, r.bottom); }); }
      else if (b === 'addContent') { el = D.add(parent, 'button', 'btn mini', '＋ 内容'); D.on(el, 'click', (e) => { const r = e.target.getBoundingClientRect(); D.menu(Object.keys(TYPE_NAMES).map((k) => ({ label: TYPE_NAMES[k], fn: () => App.addContent(layer, k) })), r.left, r.bottom); }); }
      else if (b === 'addAnimator') { el = D.add(parent, 'button', 'btn mini', '＋ 动画器'); D.on(el, 'click', () => App.addAnimator(layer)); }
      else if (b === 'addEmitter') { el = D.add(parent, 'button', 'btn mini', '＋ 发射器'); D.on(el, 'click', () => App.addEmitter(layer)); }
      else if (b === 'addAttractor') { el = D.add(parent, 'button', 'btn mini', '＋ 吸引/排斥'); D.on(el, 'click', () => App.addAttractor(layer)); }
      else if (b === 'addCollider') { el = D.add(parent, 'button', 'btn mini', '＋ 碰撞体'); D.on(el, 'click', () => App.addCollider(layer)); }
      else if (b === 'delNode') { el = D.btn(parent, 'trash', '删除节点', 'mini'); D.on(el, 'click', () => { App.begin(); N.removeNode(comp, g.node.id); App.changed(); App.end(); }); }
      else if (b === 'gotoNodes') { el = D.add(parent, 'button', 'btn mini', '打开节点视图'); D.on(el, 'click', () => App.showTab('nodes')); }
    });
  }

  function buildGroup(parent, comp, layer, g, depth, refresh) {
    const collapsed = App.ui.collapsed.has(g.key);
    const ge = D.add(parent, 'div', 'grp' + (collapsed ? ' collapsed' : '') + (depth ? ' sub' : ''));
    const head = D.add(ge, 'div', 'grp-head');
    D.add(head, 'span', 'caret', collapsed ? '▸' : '▾');
    D.add(head, 'span', 'grp-title', g.label);
    const tools = D.add(head, 'span', 'grp-tools');
    groupButtons(tools, comp, layer, g, refresh);
    D.on(head, 'click', (e) => { if (e.target.closest('button')) return; if (App.ui.collapsed.has(g.key)) App.ui.collapsed.delete(g.key); else App.ui.collapsed.add(g.key); refresh(); });
    if (collapsed) return;
    const body = D.add(ge, 'div', 'grp-body');
    g.rows.forEach((row) => buildRow(body, comp, layer, row, refresh));
    g.groups.forEach((sg) => buildGroup(body, comp, layer, sg, depth + 1, refresh));
  }

  function buildRow(parent, comp, layer, row, refresh) {
    const el = D.add(parent, 'div', 'row');
    el.dataset.key = row.key;
    D.add(el, 'span', 'r-label', row.label);
    const tools = D.add(el, 'span', 'r-tools');
    const val = D.add(el, 'span', 'r-val');
    const anim = row.prop && ['num', 'vec', 'color', 'path'].indexOf(row.kind) >= 0;
    if (anim) {
      const sw = D.btn(tools, 'stopwatch', '开启动画（之后修改只在当前时刻创建关键帧）', 'sw');
      const pv = D.btn(tools, 'prev', '上一关键帧', 'kn'), kd = D.btn(tools, 'key', '添加/移除关键帧', 'kd'), nx = D.btn(tools, 'next', '下一关键帧', 'kn');
      const ex = D.btn(tools, 'expr', '表达式（Alt+=）', 'ex');
      D.on(sw, 'click', () => { App.begin(); if (row.prop.animated || row.prop.keys.length) A.disableAnim(row.prop, App.time); else A.enableAnim(row.prop, App.time); App.changed(); App.end(); });
      D.on(kd, 'click', () => { App.begin(); if (A.keyIndexAt(row.prop, App.time) >= 0) A.removeKeyAt(row.prop, App.time); else A.setKey(row.prop, App.time, U.clone(A.keyValueAt(row.prop, App.time))); App.changed(); App.end(); });
      D.on(pv, 'click', () => { const t = A.prevKeyTime(row.prop, App.time); if (t !== null) App.setTime(t); });
      D.on(nx, 'click', () => { const t = A.nextKeyTime(row.prop, App.time); if (t !== null) App.setTime(t); });
      D.on(ex, 'click', () => { const k = 'expr:' + row.key; if (App.ui.collapsed.has(k)) App.ui.collapsed.delete(k); else App.ui.collapsed.add(k); refresh(); });
      el._sw = sw; el._kd = kd; el._ex = ex;
    }
    buildValue(val, comp, layer, row, refresh);
    if (anim && App.ui.collapsed.has('expr:' + row.key)) {
      const box = D.add(parent, 'div', 'expr');
      const ta = D.add(box, 'textarea', 'expr-ta'); ta.spellcheck = false; ta.rows = 2;
      ta.value = row.prop.expression || '';
      ta.placeholder = '例如：wiggle(3, 20)  ·  loopOut("cycle")  ·  thisComp.layer("控制器").effect("热度")("slider")';
      const err = D.add(box, 'div', 'expr-err');
      el._err = err;
      D.on(ta, 'keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || !e.shiftKey)) { ta.blur(); } });
      D.on(ta, 'focus', () => App.begin());
      D.on(ta, 'input', () => { row.prop.expression = ta.value; App.changed('value'); });
      D.on(ta, 'blur', () => { App.end(); });
    } else if (anim) el._err = null;
    parent._rows = parent._rows || [];
    parent._rows.push(el);
    el._row = row; el._layer = layer;
  }

  function updateRow(el) {
    const row = el._row, layer = el._layer;
    if (!row) return;
    const ctx = App.ctx();
    let v;
    try { v = P.rowValue(ctx, layer, row); } catch (e) { v = row.prop ? row.prop.value : null; }
    const inputs = el.querySelectorAll('.r-val .num');
    if (row.kind === 'num' && inputs[0] && !inputs[0]._typing) inputs[0].value = fmtNum(v, row);
    else if (row.kind === 'vec') { const comps = row.comps || [0, 1, 2].slice(0, row.dim || 3); comps.forEach((ci, i) => { if (inputs[i] && !inputs[i]._typing) inputs[i].value = U.fmt(v[ci] || 0, 2); }); }
    const sw = el.querySelector('.r-val .colsw'); if (sw && sw._upd) sw._upd();
    const sel = el.querySelector('.r-val .sel'); if (sel && sel._upd) sel._upd();
    const cb = el.querySelector('.r-val .chk'); if (cb && cb._upd) cb._upd();
    if (el._sw) {
      const on = row.prop.animated || row.prop.keys.length > 0, at = A.keyIndexAt(row.prop, App.time) >= 0;
      el._sw.classList.toggle('on', on); el._kd.classList.toggle('on', on); el._kd.classList.toggle('at', at);
      el._ex.classList.toggle('on', !!row.prop.expression);
      if (el._err) el._err.textContent = row.prop._err ? '⚠ ' + row.prop._err : (row.prop.expression ? '✓ 表达式已生效' : '');
    }
  }

  P.render = function (container) {
    D.clear(container);
    const comp = App.comp, ids = App.sel.layerIds;
    const refresh = () => P.render(container);
    if (!ids.length) { P.renderCompSettings(container, refresh); return; }
    const layer = M.layerById(comp, ids[0]);
    if (!layer) { P.renderCompSettings(container, refresh); return; }
    const head = D.add(container, 'div', 'prop-head');
    const sw = D.add(head, 'span', 'label-dot'); sw.style.background = layer.label || '#4da3ff';
    const nm = D.add(head, 'input', 'layer-name'); nm.value = layer.name; nm.spellcheck = false;
    D.on(nm, 'keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') nm.blur(); });
    D.on(nm, 'change', () => { App.begin(); layer.name = nm.value; App.changed(); App.end(); });
    D.add(head, 'span', 'badge', M.LAYER_TYPES[layer.type] || layer.type);
    if (ids.length > 1) D.add(head, 'span', 'badge dim', '已选 ' + ids.length + ' 个图层');
    const body = D.add(container, 'div', 'prop-body');
    body._rows = [];
    const groups = P.tree(comp, layer);
    groups.forEach((g) => buildGroup(body, comp, layer, g, 0, refresh));
    body._rows.forEach(updateRow);
  };
  P.update = function (container) {
    const body = container.querySelector('.prop-body');
    if (!body || !body._rows) return;
    body._rows.forEach(updateRow);
  };

  // 未选中图层：合成设置与场
  P.renderCompSettings = function (container, refresh) {
    const comp = App.comp;
    const head = D.add(container, 'div', 'prop-head');
    D.add(head, 'span', 'badge', '合成');
    const nm = D.add(head, 'input', 'layer-name'); nm.value = comp.name; nm.spellcheck = false;
    D.on(nm, 'keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') nm.blur(); });
    D.on(nm, 'change', () => { App.begin(); comp.name = nm.value; App.changed(); App.end(); });
    const body = D.add(container, 'div', 'prop-body');
    const g = D.add(body, 'div', 'grp');
    D.add(D.add(g, 'div', 'grp-head'), 'span', 'grp-title', '合成设置');
    const gb = D.add(g, 'div', 'grp-body');
    const st = (label, get, set, opt) => {
      const r = D.add(gb, 'div', 'row'); D.add(r, 'span', 'r-label', label);
      const v = D.add(r, 'span', 'r-val');
      numField(v, opt || {}, get, (x) => { App.begin(); set(x); App.changed(); App.end(); });
    };
    st('宽度', () => comp.width, (v) => { comp.width = Math.max(16, Math.round(v)); }, { min: 16, max: 7680, int: true });
    st('高度', () => comp.height, (v) => { comp.height = Math.max(16, Math.round(v)); }, { min: 16, max: 7680, int: true });
    st('帧率', () => comp.fps, (v) => { comp.fps = U.clamp(Math.round(v), 1, 120); }, { min: 1, max: 120, int: true });
    st('时长（秒）', () => comp.duration, (v) => { comp.duration = Math.max(0.1, v); if (comp.workEnd > comp.duration) comp.workEnd = comp.duration; }, { min: 0.1, step: 0.1 });
    st('工作区开始', () => comp.workStart, (v) => { comp.workStart = U.clamp(v, 0, comp.duration); }, { min: 0, step: 0.1 });
    st('工作区结束', () => comp.workEnd, (v) => { comp.workEnd = U.clamp(v, 0, comp.duration); }, { min: 0, step: 0.1 });
    const cr = D.add(gb, 'div', 'row'); D.add(cr, 'span', 'r-label', '背景颜色');
    const cv = D.add(D.add(cr, 'span', 'r-val'), 'input', 'colsw'); cv.type = 'color'; cv.value = U.rgb2hex(comp.bgColor);
    D.on(cv, 'input', () => { const c = U.hex2rgb(cv.value); comp.bgColor = [c[0], c[1], c[2], comp.bgColor[3] === undefined ? 1 : comp.bgColor[3]]; App.changed('value'); });
    const mb = comp.motionBlur;
    const mr = D.add(gb, 'div', 'row'); D.add(mr, 'span', 'r-label', '运动模糊');
    const mv = D.add(mr, 'span', 'r-val');
    const cb = D.add(mv, 'input', 'chk'); cb.type = 'checkbox'; cb.checked = !!mb.enabled;
    D.on(cb, 'change', () => { App.begin(); mb.enabled = cb.checked; App.changed(); App.end(); });
    st('快门角度', () => mb.shutterAngle, (v) => { mb.shutterAngle = U.clamp(v, 0, 720); }, { min: 0, max: 720 });
    st('快门相位', () => mb.shutterPhase, (v) => { mb.shutterPhase = U.clamp(v, -360, 360); }, { min: -360, max: 360 });
    st('取样数', () => mb.samples, (v) => { mb.samples = U.clamp(Math.round(v), 2, 32); }, { min: 2, max: 32, int: true });
    // 场
    const fg = D.add(body, 'div', 'grp');
    const fh = D.add(fg, 'div', 'grp-head'); D.add(fh, 'span', 'caret', '▾'); D.add(fh, 'span', 'grp-title', '空间场（' + comp.fields.length + '）');
    const ft = D.add(fh, 'span', 'grp-tools');
    const addF = D.add(ft, 'button', 'btn mini', '＋ 场');
    D.on(addF, 'click', (e) => { const r = e.target.getBoundingClientRect(); D.menu([['falloff', '距离衰减场'], ['noise', '噪声场'], ['vortex', '旋涡场']].map((o) => ({ label: o[1], fn: () => { App.begin(); const f = M.field(o[0]); f.position.value = [comp.width / 2, comp.height / 2, 0]; comp.fields.push(f); App.changed(); App.end(); } })), r.left, r.bottom); });
    const fb = D.add(fg, 'div', 'grp-body');
    if (!comp.fields.length) D.add(fb, 'div', 'hint pad', '还没有场。场可以同时作用于几何顶点与粒子。');
    comp.fields.forEach((f, i) => {
      const sg = D.add(fb, 'div', 'grp sub');
      const sh = D.add(sg, 'div', 'grp-head'); D.add(sh, 'span', 'grp-title', f.name + ' · ' + ({ falloff: '距离衰减', noise: '噪声', vortex: '旋涡' }[f.type]));
      const stt = D.add(sh, 'span', 'grp-tools');
      const del = D.btn(stt, 'trash', '删除场', 'mini');
      D.on(del, 'click', () => { App.begin(); comp.fields.splice(i, 1); comp.nodeGraph.nodes.forEach((n) => { if (n.params.fieldId && n.params.fieldId.value === f.id) n.params.fieldId.value = ''; }); App.changed(); App.end(); });
      const sb = D.add(sg, 'div', 'grp-body');
      const row = (label, prop, kind, opt) => { const r = D.add(sb, 'div', 'row'); D.add(r, 'span', 'r-label', label); const v = D.add(r, 'span', 'r-val'); const rr = R('f|' + f.id + '|' + label, label, prop, kind, opt); buildValue(v, comp, null, rr, refresh); };
      row('位置', f.position, 'vec', { dim: 3 }); row('范围半径', f.radius, 'num', { min: 0 }); row('强度', f.strength, 'num', { step: 0.1 });
      if (f.type === 'falloff') row('方向', f.direction, 'vec', { dim: 3 });
      if (f.type === 'noise') { row('频率', f.frequency, 'num', { step: 0.0001 }); row('倍频', f.octaves, 'num', { min: 1, max: 6, int: true }); row('演化', f.evolution, 'num', { step: 0.1 }); row('种子', f.seed, 'num', { int: true }); }
      if (f.type === 'vortex') { row('轴向', f.axis, 'vec', { dim: 3 }); row('向心', f.pull, 'num', { step: 0.01 }); }
      const br = D.add(sb, 'div', 'row'); D.add(br, 'span', 'r-label', '混合');
      const bv = D.add(br, 'span', 'r-val'); const sel = D.add(bv, 'select', 'sel');
      [['add', '相加'], ['max', '取最大'], ['subtract', '相减']].forEach((o) => { const op = D.add(sel, 'option', null, o[1]); op.value = o[0]; });
      sel.value = f.blend || 'add';
      D.on(sel, 'change', () => { App.begin(); f.blend = sel.value; App.changed(); App.end(); });
    });
    void refresh;
  };
})();
