function demo() {
  let c = composition("锻字 · 主合成", 1920, 1080, 15, 30),
    add = (type, name) => {
      let l = layer(type, name, c);
      c.layers.unshift(l);
      return l;
    },
    put = (l, obj) => Object.assign(l.p, obj);
  P = { name: "锻字", comps: [c] };
  C = c;
  time = 0;
  trackSel = [];
  expanded = {};
  c.markers = [
    [0, "起笔"],
    [3, "铸形"],
    [6.5, "锻打"],
    [11, "淬冷"],
  ];
  let audio = add("sound", "锻造 · 声轨");
  audio.tone = "钟鸣";
  audio.notes = [
    [0, 110, 0.4, 4],
    [0.8, 329, 0.3, 2],
    [1.45, 440, 0.34, 2],
    [2.15, 493, 0.4, 3],
    [3, 82, 0.6, 5],
    [4, 165, 0.4, 4],
    [5.3, 220, 0.3, 3],
    [6.5, 65, 0.5, 4],
    [7.6, 50, 1, 2],
    [8.97, 59, 1, 2],
    [10.37, 44, 1, 4],
    [11.1, 330, 0.4, 4],
    [12.6, 110, 0.3, 2],
  ];
  audio.p.gain = 34;
  let back = add("texture", "暗场 · 刻度盘");
  back.pattern = "星盘";
  back.lock = true;
  put(back, { fill: "#070a10", stroke: "#586b82", density: 64 });
  let dust = add("particle", "余烬 · 浮尘");
  put(dust, {
    position: [960, 1050, -180],
    direction: [0, -0.9, 0],
    spread: 135,
    speed: 520,
    gravity: -10,
    life: 3,
    drag: 0.43,
    rate: 62,
    pSize: 4,
    trail: 0.042,
    width: 1.4,
    pLast: "#ff3c00",
    pColor: "#ff8426",
  });
  animate(dust, "rate", 0, 62, 6, 90, 10.5, 180, 13, 0);
  let sun = add("light", "轮廓光");
  sun.light = "平行光";
  put(sun, { position: [350, -240, 530], color: "#ffe3be", intensity: 2.6 });
  let light = add("light", "熔炉 · 点光");
  light.cast = false;
  put(light, { position: [1300, 970, 420], color: "#ff641c", intensity: 1.5 });
  animate(
    light,
    "intensity",
    0,
    1,
    3,
    2,
    6,
    4,
    7.5,
    2,
    7.6,
    10,
    8.3,
    2,
    8.97,
    12,
    9.5,
    2,
    10.37,
    12,
    11,
    5,
    13.8,
    0.003,
  );
  let text = add("text", "字胚 · 火");
  text.three = true;
  put(text, {
    font: 820,
    depth: 12,
    bevel: 3,
    grain: 82,
    metal: 88,
    rough: 38,
    color: "#ff5309",
    fill: "#a8a099",
    position: [960, 536, 0],
  });
  animate(text, "write", 0, 8.5, 2.94, 100);
  let ink=layer("particle","笔锋 · 飞焰",c)
  c.layers.splice(c.layers.indexOf(dust),0,ink)
  ink.source=text.id;ink.emit="书写前沿";ink.end=3.34
  put(ink,{direction:[-.4,-1,.7],spread:120,gravity:460,rate:180,life:.39,speed:186,drag:2.3,pSize:5.4,pEnd:.3,pColor:'#fffbd3',pLast:'#ff6714',trail:.066,trailColor:'#ffa133',width:1.8,seed:57})
  animate(ink,'rate',0,165,.92,195,2.7,220,2.94,0)
  
  text.keys.write.forEach((k) => (k.i = k.o = "linear"));
  animate(text, "depth", 0, 12, 2.8, 12, 5.55, 176, 7.6, 150, 10.37, 124, 13, 151);
  animate(text, "bevel", 0, 2, 2.8, 2, 5, 10, 9, 7, 13, 9);
  animate(
    text,
    "fill",
    0,
    "#d96825",
    2.94,
    "#ffa746",
    5.6,
    "#fe7a1a",
    10.45,
    "#ff9437",
    12,
    "#c7784c",
    14,
    "#c5d6ee",
  );
  animate(
    text,
    "emission",
    0,
    0,
    2.95,
    0,
    4,
    28,
    6.75,
    48,
    7.53,
    25,
    7.6,
    95,
    8.6,
    26,
    8.97,
    85,
    9.6,
    30,
    10.37,
    100,
    11,
    45,
    13.6,
    0,
  );
  animate(text,"grain",0,74,5.6,82,10.4,79,12.8,61,14.15,47);
  animate(text, "rotation", 0, -4, 3, 0, 5.7, -8, 7, 2, 11, 0, 13.8, -4);
  animate(
    text,
    "scale",
    0,
    [97, 97, 100],
    3,
    [100, 100, 100],
    7.52,
    [100, 100, 100],
    7.66,
    [104, 90, 96],
    8.41,
    [101, 98, 100],
    8.97,
    [107, 89, 99],
    9.72,
    [102, 97, 99],
    10.4,
    [108, 87, 104],
    11.6,
    [102, 96, 100],
    13.7,
    [100, 100, 100],
  );
  let src = node(text, "source", 50, 46),
    out = node(text, "output", 392, 54);
  out.inputs.geo = src.id;
  let hammer = add("solid", "锻锤 · 钢");
  hammer.start = 6.55;
  hammer.end = 11.27;
  put(hammer, {
    size: [358, 240],
    depth: 320,
    bevel: 16,
    fill: "#444d58",
    grain: 81,
    metal: 90,
    rough: 29,
    radius: 16,
  });
  animate(
    hammer,
    "position",
    6.55,
    [1000, -550, 155],
    7.14,
    [1030, -190, 155],
    7.34,
    [1030, -234, 155],
    7.6,
    [994, 293, 155],
    7.89,
    [1000, 32, 155],
    8.62,
    [915, -220, 155],
    8.97,
    [914, 365, 155],
    9.22,
    [920, 70, 155],
    10.03,
    [1080, -285, 155],
    10.37,
    [1090, 415, 155],
    10.56,
    [1090, 388, 155],
    11.27,
    [1250, -730, 155],
  );
  for (let i of [3, 6, 9]) {
    hammer.keys.position[i].i = "linear";
    hammer.keys.position[i - 1].out = [0.6, 0];
  }
  animate(hammer, "rotation", 6.55, 18, 7.6, -4, 8.62, -15, 8.97, 5, 10.03, 17, 10.37, -5, 11.27, 24);
  for (let [name, pos, size, depth, fill] of [
    ["锤面", [0, 104, 0], [375, 45], 334, "#aba7a2"],
    ["箍环", [0, 55, 0], [365, 14], 331, "#b88242"],
    ["锤柄", [561, -22, 0], [815, 76], 82, "#6d3620"],
  ]) {
    let b = add("solid", name);
    b.parent = hammer.id;
    b.start = hammer.start;
    b.end = hammer.end;
    put(b, { position: pos, size, depth, fill, grain: 70, metal: 68, rough: 28, bevel: 6, radius: 9 });
  }
  function detail(name, size, pos, depth, fill, bevel, shape = "rect") {
    let z = layer("solid", name, c);
    c.layers.splice(c.layers.indexOf(back), 0, z);
    z.parent = hammer.id;
    z.start = hammer.start;
    z.end = hammer.end;
    z.shape = shape;
    put(z, { size, position: pos, depth, fill, grain: 32, metal: 85, rough: 26, bevel, radius: 6 });
    return z;
  }
  detail("锤冠 · 拉丝钢", [314, 27], [0, -122, 0], 296, "#6a7075", 6);
  detail("嵌板 · 乌钢", [255, 98], [0, -27, 162], 6, "#222830", 4);
  let rivets = detail("铆钉 · 黄铜", [23, 23], [-101, -27, 171], 9, "#bf8b4d", 3, "ellipse"),
    repeatId = operation(rivets, "repeat");
  put(rivets, { [repeatId + "count"]: 2, [repeatId + "move"]: [202, 0] });
  let collar = detail("锤柄 · 铜箍", [21, 84], [249, -22, 0], 92, "#c6904a", 3),
    band = operation(collar, "repeat");
  put(collar, { [band + "count"]: 3, [band + "move"]: [29, 0] });
  let stamp = detail("锻印", [40, 40], [0, -26, 170], 6, "#c78e4e", 2);
  stamp.p.rotation = 45;
  stamp.p.radius = 2;
  let swirl = add("field", "热流 · 旋涡");
  put(swirl, { position: [1000, 390, 20], range: 670, strength: 0 });
  animate(swirl, "strength", 6, 0, 7.6, 35, 8.1, 0, 8.97, -46, 9.6, 0, 10.37, 60, 11.7, 0);
  text.fields = [swirl.id];
  let sparks = add("particle", "火花 · 迸发");
  sparks.emit = "局部表面";
  sparks.source = text.id;
  sparks.fields = [swirl.id];
  sparks.start = 7.53;
  sparks.end = 13.8;
  put(sparks, {
    direction: [0, -0.45, 0.3],
    rate: 0,
    speed: 1530,
    spread: 160,
    drag: 1.06,
    gravity: 850,
    pSize: 8,
    pEnd: 0.5,
    pColor: "#fff7b7",
    pLast: "#ff4703",
    trail: 0.145,
    trailColor: "#ff941c",
    width: 4.2,
    life: 1.65,
  });
  for (let [t, x, y] of [
    [7.6, 994, 367],
    [8.97, 914, 459],
    [10.37, 1090, 510],
  ]) {
    animate(sparks, "rate", t - 0.04, 0, t, 3200, t + 0.08, 1450, t + 0.24, 0);
    animate(sparks, "position", t - 0.4, [x, y, 90], t + 0.38, [x, y, 90]);
    let id = uid(),
      p = [x - 960, y - 536];
    text.pins.push({ base: p, id });
    put(text, { [id + "turn"]: 0, [id + "range"]: 290, [id + "factor"]: 100, [id + "pin"]: p });
    animate(text, id + "pin", t - 0.105, p, t + 0.02, plus(p, [4, 85]), t + 0.51, plus(p, [0, 19]), 13.5, p);
    animate(text, id + "factor", t - 0.14, 100, t, 74, t + 0.48, 100);
  }
  let emitterNode = node(text, "emit", 680, 46);
  emitterNode.source = sparks.id;
  emitterNode.inputs.geo = out.id;
  out.x = 376;
  out.y = 71;
  let b = add("adjust", "辉光 · 调色"),
    fx = effect(b, "glow");
  b.p[fx + "glow"] = 17;
  animate(
    b,
    fx + "power",
    0,
    46,
    2.8,
    52,
    5,
    29,
    7,
    20,
    7.6,
    50,
    8,
    17,
    8.97,
    50,
    9.4,
    17,
    10.37,
    59,
    11,
    28,
    13.5,
    9,
  );
  let cam = add("camera", "主摄像机");
  put(cam, { focus: 1550, fov: 38.4 });
  animate(
    cam,
    "position",
    0,
    [1010, 468, 1620],
    2.9,
    [960, 540, 1520],
    5.2,
    [1860, 764, 1200],
    6.55,
    [1530, 970, 1320],
    7.59,
    [760, 915, 1280],
    7.66,
    [730, 855, 1260],
    8.8,
    [590, 800, 1280],
    8.99,
    [670, 861, 1230],
    9.85,
    [1080, 920, 1440],
    10.43,
    [1320, 955, 1190],
    11.6,
    [1600, 710, 1420],
    14.1,
    [1210, 410, 1540],
  );
  animate(cam, "aperture", 0, 0, 3, 0, 5, 24, 6.7, 0, 11, 0, 12.5, 14, 14, 0);
  cam.expr.focus = "linear(time, 3, 5, 1550, 1390)";
  c.layers = c.layers.filter((l) => l != text);
  c.layers.splice(2, 0, text);
  animate(back, "stroke", 0, "#586b82", 10.7, "#586b82", 13.7, "#42618e");
  let cool = effect(back, "hsl");
  animate(back, cool + "sat", 0, 100, 11, 100, 14, 46);
  animate(back,"fill",0,"#070a10",10.8,"#070a10",14,"#040d1a");
  animate(back,cool+"hue",0,0,11,0,14,-19);
  animate(dust, "opacity", 0, 100, 11, 100, 13.65, 0);
  c.layers.splice(c.layers.indexOf(hammer), 1);
  c.layers.splice(4, 0, hammer);
  c.layers.splice(c.layers.indexOf(audio), 1);
  c.layers.splice(5, 0, audio);
  animate(
    dust,
    "position",
    0,
    [320, 1110, -200],
    3,
    [1460, 1150, -170],
    6.5,
    [550, 1140, -230],
    10.8,
    [1390, 1160, -180],
    14.3,
    [1050, 1270, -130],
  );
  animate(text, "rough", 0, 38, 6, 43, 10.5, 39, 14, 18);
  animate(sun, "color", 0, "#ffe3be", 9, "#fff0ce", 13.7, "#e0efff");
  animate(
    sun,
    "position",
    0,
    [350, -240, 530],
    10.5,
    [350, -240, 530],
    13.2,
    [1270, 145, 980],
    14.4,
    [1620, 80, 930],
  );
  S = [text.id];
  prop = "depth";
  helpers = false;
  invalidate();
}
