// demo.js — builds the default 15s "锻字" demo project entirely from editable layers/keys/expressions
import { makeProject, makeComp, makeLayer, makeProp, setKeyframe } from './model.js';
import { glyphPaths, getGlyphs } from './glyphs.js';
import { makeGraph, makeNode } from './nodes.js';
import { textPaths } from './mesh3d.js';

function kf(p, t, val, ot, it) {
  const k = setKeyframe(p, t, val);
  if (ot) k.ot = { type: ot, x: 0.4, y: 1 };
  if (it) k.it = { type: it, x: 0.6, y: 0 };
  return k;
}
const ease = (p, t, val) => kf(p, t, val, 'bezier', 'bezier');
const lin = (p, t, val) => kf(p, t, val, 'linear', 'linear');

export function buildDemoProject() {
  const project = makeProject('锻字工坊 · 示例工程');
  const comp = makeComp('主合成 · 锻字', 1280, 720, 30, 15);
  comp.bg = [0.045, 0.05, 0.065];
  comp.motionBlur = { enabled: true, shutterAngle: 180, shutterPhase: 0 };
  project.comps.push(comp);
  project.activeCompId = comp.id;

  const LAYERS = comp.layers;
  const add = (layer) => { LAYERS.push(layer); return layer; };

  // ---------- camera ----------
  const cam = add(makeLayer('camera', '摄像机'));
  cam.inPoint = 0; cam.outPoint = 15;
  // point of interest follows the 字块 via expression (cross-layer reference)
  cam.content.pointOfInterest.ex = 'thisComp.layer("字块").transform.position';
  // fov driven by heat control on 控制器
  cam.content.fov.ex = '46 + thisComp.layer("控制器").transform.scale[0] * 0.09';
  cam.content.aperture = makeProp(5.6);
  cam.content.focusDistance = makeProp(900);
  const camPos = cam.transform.position;
  const shake = [[6.4, 7], [8.0, 6], [9.6, 8]];
  const basePath = [[0, [640, 360, -880]], [4.0, [640, 360, -850]], [5.4, [780, 330, -800]], [11.2, [780, 330, -800]], [15, [640, 360, -980]]];
  for (const [t, v] of basePath) ease(camPos, t, v);
  // add shake bumps
  for (const [ts, amp] of shake) {
    const i = basePath.findIndex(([t]) => t >= ts - 0.01);
    const bv = basePath[Math.max(0, i - 1)][1];
    ease(camPos, ts - 0.12, bv);
    ease(camPos, ts, [bv[0] + amp, bv[1] - amp * 0.6, bv[2]]);
    ease(camPos, ts + 0.09, [bv[0] - amp * 0.7, bv[1] + amp * 0.5, bv[2]]);
    ease(camPos, ts + 0.22, bv);
  }
  camPos.k.sort((a, b) => a.t - b.t);

  // ---------- lights ----------
  const key = add(makeLayer('light', '主光源'));
  key.content.lightType = 'directional';
  key.content.castShadow = true;
  key.transform.position = makeProp([640, 360, -1600]);
  key.transform.rotation = makeProp([0, 180, 0]);
  key.content.color = makeProp([1, 0.95, 0.88, 1]);
  key.content.intensity = makeProp(1.4);

  const fill = add(makeLayer('light', '补光'));
  fill.content.lightType = 'point';
  fill.transform.position = makeProp([1050, 80, -500]);
  fill.content.color = makeProp([0.55, 0.7, 1, 1]);
  fill.content.intensity = makeProp(0.7);
  fill.content.intensity.ex = '0.7 + wiggle(2.2, 0.06)'; // 可复现 wiggle

  // ---------- node graphs: anvil / hammer / ground ----------
  const anvilG = makeGraph();
  {
    const p = makeNode('primitive', 40, 60); p.params.kind = 'box'; p.params.size = makeProp([760, 90, 520]);
    const t = makeNode('transform', 260, 60); t.params.position = makeProp([640, 470, 120]);
    const o = makeNode('output', 480, 60);
    t.inputs.geo = { node: p.id, port: 'geo' };
    o.inputs.geo = { node: t.id, port: 'geo' };
    anvilG.nodes.push(p, t, o);
  }
  project.graphs[anvilG.id] = anvilG;
  const anvil = add(makeLayer('geo3d', '锻台'));
  anvil.content.source = 'node'; anvil.content.graphId = anvilG.id;
  anvil.content.collideWith = true;
  anvil.content.material.baseColor = makeProp([0.16, 0.17, 0.2, 1]);
  anvil.content.material.metallic = makeProp(0.85);
  anvil.content.material.roughness = makeProp(0.5);

  const groundG = makeGraph();
  {
    const p = makeNode('primitive', 40, 60); p.params.kind = 'plane'; p.params.size = makeProp([5000, 5000, 1]);
    const t = makeNode('transform', 260, 60);
    t.params.position = makeProp([640, 620, 300]);
    t.params.rotation = makeProp([90, 0, 0]);
    const o = makeNode('output', 480, 60);
    t.inputs.geo = { node: p.id, port: 'geo' };
    o.inputs.geo = { node: t.id, port: 'geo' };
    groundG.nodes.push(p, t, o);
  }
  project.graphs[groundG.id] = groundG;
  const ground = add(makeLayer('geo3d', '地面'));
  ground.content.source = 'node'; ground.content.graphId = groundG.id;
  ground.content.material.baseColor = makeProp([0.07, 0.075, 0.09, 1]);
  ground.content.material.metallic = makeProp(0.2);
  ground.content.material.roughness = makeProp(0.9);
  ground.content.castShadow = false;

  const hammerG = makeGraph();
  let hammerT;
  {
    const p = makeNode('primitive', 40, 60); p.params.kind = 'box'; p.params.size = makeProp([230, 130, 230]);
    hammerT = makeNode('transform', 260, 60);
    const o = makeNode('output', 480, 60);
    hammerT.inputs.geo = { node: p.id, port: 'geo' };
    o.inputs.geo = { node: hammerT.id, port: 'geo' };
    hammerG.nodes.push(p, hammerT, o);
  }
  project.graphs[hammerG.id] = hammerG;
  const hammer = add(makeLayer('geo3d', '锤子'));
  hammer.content.source = 'node'; hammer.content.graphId = hammerG.id;
  hammer.content.material.baseColor = makeProp([0.32, 0.33, 0.38, 1]);
  hammer.content.material.metallic = makeProp(0.9);
  hammer.content.material.roughness = makeProp(0.35);
  // hammer strike animation in the node transform (预备-加速-收势)
  const strikes = [
    { t: 6.4, x: 545, y: 178 },
    { t: 8.0, x: 705, y: 168 },
    { t: 9.6, x: 648, y: 188 },
  ];
  const hp = hammerT.params.position;
  const hr = hammerT.params.rotation;
  ease(hp, 0, [640, -170, 60]);
  ease(hp, 5.2, [640, -170, 60]);
  let prev = [640, -170, 60];
  for (const s of strikes) {
    ease(hp, s.t - 0.55, [prev[0], -215, 60]);            // 预备: 抬起
    ease(hp, s.t - 0.12, [s.x, -235, 60]);
    ease(hp, s.t, [s.x, s.y, 60]);                          // 锤击
    ease(hp, s.t + 0.07, [s.x, s.y - 10, 60]);               // 回弹
    ease(hp, s.t + 0.45, [s.x, -170, 60]);                  // 收势
    lin(hr, s.t - 0.12, [0, 0, (s.x - 640) * 0.03]);
    lin(hr, s.t + 0.2, [0, 0, 0]);
    prev = [s.x, -170, 60];
  }
  ease(hp, 15, [640, -170, 60]);
  hp.k.sort((a, b) => a.t - b.t);

  // ---------- 字块 (extruded text) ----------
  const block = add(makeLayer('geo3d', '字块'));
  block.content.source = 'text';
  block.content.text = '锻';
  block.content.fontSize = makeProp(300);
  block.transform.position = makeProp([640, 265, 100]);
  block.content.collideWith = true;
  // extrude grows during 成块
  const ex = block.content.extrude;
  lin(ex, 0, 0); lin(ex, 4.0, 0); ease(ex, 5.2, 95); lin(ex, 15, 95);
  block.content.bevel = makeProp(12);
  // opacity in
  const bop = block.transform.opacity;
  lin(bop, 0, 0); lin(bop, 4.0, 0); ease(bop, 4.6, 100); lin(bop, 15, 100);
  // material: hot metal, cooling down
  const mat = block.content.material;
  mat.baseColor = makeProp([0.5, 0.52, 0.58, 1]);
  mat.metallic = makeProp(0.95);
  mat.roughness = makeProp(0.32);
  mat.emissive = makeProp([1, 0.42, 0.08, 1]);
  const es = mat.emissiveStrength;
  lin(es, 0, 0); lin(es, 4.2, 0); ease(es, 5.4, 2.6);       // heat up
  for (const s of strikes) { lin(es, s.t, 2.6); ease(es, s.t + 0.06, 5.5); ease(es, s.t + 0.5, 2.6); }
  ease(es, 11.5, 2.6); ease(es, 13.4, 0); lin(es, 15, 0);     // cool down
  es.k.sort((a, b) => a.t - b.t);
  // pins: dents at strike points
  const pinPts = [[-95, -55], [65, 40], [8, -95]];
  block.content.pins = pinPts.map(([x, y], i) => {
    const s = strikes[i];
    const pos = makeProp([x, y, 95]);
    lin(pos, 0, [x, y, 95]);
    lin(pos, s.t - 0.05, [x, y, 95]);
    ease(pos, s.t + 0.05, [x, y, 42]);
    ease(pos, s.t + 0.7, [x, y, 60]);
    lin(pos, 15, [x, y, 60]);
    pos.k.sort((a, b) => a.t - b.t);
    return {
      mode: 'position',
      base: makeProp([x, y, 95]),
      position: pos,
      rotation: makeProp(0),
      scale: makeProp(1),
      radius: makeProp(170),
    };
  });

  // ---------- 火星粒子 ----------
  const sparks = add(makeLayer('particle', '火星'));
  sparks.content.source = 'surface';
  sparks.content.sourceRefId = block.id;
  sparks.transform.position = makeProp([0, 0, 0]);
  const rate = sparks.content.rate;
  lin(rate, 0, 0);
  for (const s of strikes) {
    lin(rate, s.t - 0.05, 0);
    lin(rate, s.t + 0.02, 420);
    ease(rate, s.t + 0.55, 0);
  }
  lin(rate, 15, 0);
  rate.k.sort((a, b) => a.t - b.t);
  sparks.content.life = makeProp(0.9);
  sparks.content.seed = makeProp(7);
  sparks.content.speed = makeProp(520);
  sparks.content.dirSpread = makeProp(28);
  sparks.content.gravity = makeProp([0, 1000, 0]);
  sparks.content.drag = makeProp(0.4);
  sparks.content.sizeStart = makeProp(8);
  sparks.content.sizeEnd = makeProp(2);
  sparks.content.colorStart = makeProp([1, 0.8, 0.3, 1]);
  sparks.content.colorEnd = makeProp([0.35, 0.06, 0.01, 1]);
  sparks.content.opacityStart = makeProp(100);
  sparks.content.opacityEnd = makeProp(0);
  sparks.content.collide = true;
  sparks.content.restitution = makeProp(0.42);
  sparks.content.friction = makeProp(0.25);
  sparks.content.trail = makeProp(0.6);
  sparks.content.trailWidth = makeProp(2.5);
  sparks.content.onCollide = 'bounce';

  // ---------- 笔画 (write-on strokes from glyph outlines) ----------
  const stroke = add(makeLayer('shape', '笔画'));
  stroke.transform.position = makeProp([640, 265, 60]);
  const sop = stroke.transform.opacity;
  lin(sop, 0, 100); lin(sop, 4.2, 100); ease(sop, 5.3, 0); lin(sop, 15, 0);
  const paths = textPaths('锻', 300);
  const items = [];
  paths.forEach((p, i) => {
    const start = 0.1 + i * 0.13;
    const endP = makeProp(0);
    lin(endP, 0, 0); lin(endP, start, 0); ease(endP, start + 0.5, 100); lin(endP, 15, 100);
    const st = makeProp(0);
    items.push({
      type: 'group', name: '笔画' + (i + 1),
      transform: { position: makeProp([0, 0]), scale: makeProp([100, 100]), rotation: makeProp(0), opacity: makeProp(100) },
      items: [
        { type: 'path', name: '轮廓' + (i + 1), shape: makeProp(p) },
        { type: 'trim', start: st, end: endP, offset: makeProp(0), mode: 'simultaneously' },
        { type: 'stroke', color: makeProp([1, 0.85, 0.55, 1]), width: makeProp(9), opacity: makeProp(100) },
      ],
    });
  });
  stroke.content.items = items;
  stroke.effects.push({
    type: 'glow', enabled: true,
    params: {
      threshold: makeProp(30), radius: makeProp(16), intensity: makeProp(1.2),
      color: makeProp([1, 0.55, 0.15, 1]),
    },
  });
  // glow follows heat control (cross-layer expression on effect param)
  stroke.effects[0].params.intensity.ex = '0.8 + thisComp.layer("控制器").transform.scale[0] * 0.02';

  // ---------- 控制器 (null with control props) ----------
  const ctrl = add(makeLayer('null', '控制器'));
  // heat stored in scale[0] 0..100
  const heat = ctrl.transform.scale;
  lin(heat, 0, [0, 0, 0]); lin(heat, 4.2, [0, 0, 0]); ease(heat, 5.4, [100, 100, 100]); ease(heat, 11.5, [100, 100, 100]); ease(heat, 13.6, [0, 0, 0]); lin(heat, 15, [0, 0, 0]);
  heat.k.sort((a, b) => a.t - b.t);

  // ---------- 标题文字 ----------
  const title = add(makeLayer('text', '标题'));
  title.content.text = '千锤百炼 · 锻';
  title.content.fontSize = makeProp(44);
  title.content.leading = makeProp(52);
  title.content.color = makeProp([1, 0.85, 0.6, 1]);
  title.content.align = 'center';
  title.transform.position = makeProp([640, 660, 0]);
  // loopOut pingpong bobbing via expression over two keyframes
  const tp = title.transform.position;
  lin(tp, 0, [640, 660, 0]); lin(tp, 15, [640, 648, 0]);
  tp.ex = 'loopOut("pingpong") ? [value[0], value[1], value[2]] : value';
  const top2 = title.transform.opacity;
  lin(top2, 0, 0); ease(top2, 1.2, 85); lin(top2, 12.8, 85); ease(top2, 14.2, 0); lin(top2, 15, 0);

  // ---------- 配乐 ----------
  const audio = add(makeLayer('audio', '配乐'));
  audio.content.kind = 'drone';
  audio.content.baseFreq = makeProp(55);
  audio.content.gain = makeProp(0.5);
  audio.content.dur = makeProp(15);
  audio.content.events = [
    { t: 6.4, kind: 'hit', freq: 82, dur: 0.7, gain: 0.95 },
    { t: 8.0, kind: 'hit', freq: 70, dur: 0.7, gain: 0.9 },
    { t: 9.6, kind: 'hit', freq: 92, dur: 0.8, gain: 1.0 },
    { t: 6.28, kind: 'whoosh', freq: 300, dur: 0.35, gain: 0.25 },
    { t: 7.88, kind: 'whoosh', freq: 300, dur: 0.35, gain: 0.22 },
    { t: 9.48, kind: 'whoosh', freq: 300, dur: 0.35, gain: 0.22 },
    { t: 13.2, kind: 'chime', freq: 220, dur: 1.6, gain: 0.4 },
    { t: 0.2, kind: 'pluck', freq: 330, dur: 0.5, gain: 0.25 },
  ];

  // layer order (top first): camera, lights, text title, sparks, hammer, block, stroke, anvil, ground, ctrl, audio
  comp.layers.length = 0;
  comp.layers.push(cam, key, fill, title, sparks, hammer, block, stroke, anvil, ground, ctrl, audio);
  return project;
}
