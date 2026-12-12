const icons = {
  select: "M5 3l14 10-7 1-4 7z",
  hand: "M7 12V5a1.5 1.5 0 013 0v6-8a1.5 1.5 0 013 0v8-7a1.5 1.5 0 013 0v8-5a1.5 1.5 0 013 0v8c0 9-11 8-13 3l-4-7q1-3 5 1",
  rotate: "M5 6a9 9 0 11-2 9M5 2v5h5",
  anchor: "M12 2v6m0 8v6M2 12h6m8 0h6M5 12a7 7 0 1014 0 7 7 0 10-14 0",
  pen: "M4 20l3-13 9-4 5 5-4 9zM4 20l7-7m-1-2a2 2 0 104 0 2 2 0 10-4 0M14 4l6 6",
  rect: "M3 4h18v16H3z",
  ellipse: "M2 12a10 9 0 1020 0 10 9 0 10-20 0",
  text: "M4 7V4h16v3M12 4v16m-4 0h8",
  shape: "M3 4h13v13H3zM10 15a6 6 0 106-6",
  pin: "M10 4l10 10m-8-8l-6 4H3l11 11v-3l4-6M8 16l-6 6",
  solid: "M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10",
  particle: "M9 2q0 8-7 9 7 0 7 9 1-9 8-9-8-1-8-9M18 2v6m-3-3h6m-3 10v6m-3-3h6",
  field: "M12 12q4 0 2-3t-5 0q-5 6 3 9t9-7C21-1 2-2 2 12q0 8 9 10",
  light: "M7 12a5 5 0 1010 0 5 5 0 10-10 0M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12l2 2M4 20l2-2M18 6l2-2",
  camera: "M2 6h13v12H2zM15 10l7-4v12l-7-4z",
  sound: "M3 10h4l5-5v14l-5-5H3zM16 9q3 3 0 6m3-9q5 6 0 12",
  mute: "M3 10h4l5-5v14l-5-5H3zM16 9l6 6m0-6l-6 6",
  adjust: "M2 12a10 10 0 1020 0 10 10 0 10-20 0M12 2v20m3-19v18m3-16v14",
  null: "M4 4h16v16H4zM9 12h6m-3-3v6",
  texture: "M3 4h18v16H3zM3 16l7-7 11 11m-7-6l3-3 4 4",
  comp: "M2 4h20v16H2zM2 8h20M2 16h20M7 4v4m5-4v4m5-4v4M7 16v4m5-4v4m5-4v4",
  folder: "M2 6q0-2 2-2h5l2 3h11v13H2z",
  file: "M5 2h10l4 5v15H5zM14 2v6h5",
  save: "M4 3h13l4 4v14H3V3zM7 3v6h9V3M7 21v-8h10v8",
  undo: "M9 5l-6 6 6 6M3 11h11q6 0 6 7",
  redo: "M15 5l6 6-6 6m6-6H10q-6 0-6 7",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  close: "M5 5l14 14m0-14L5 19",
  down: "M6 9l6 6 6-6",
  right: "M9 6l6 6-6 6",
  prev: "M15 6l-6 6 6 6",
  more: "M4 12h1m6 0h1m6 0h1",
  snap: "M5 4v10a7 7 0 0014 0V4h-5v10a2 2 0 01-4 0V4zM5 8h5m4 0h5",
  layout: "M2 4h20v16H2zM8 4v11M2 15h20M16 4v11",
  fit: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  grid: "M3 3h18v18H3zM9 3v18m6-18v18M3 9h18M3 15h18",
  alpha: "M3 3h18v18H3zM3 12h18M12 3v18M4 4l7 7M4 8l3 3m2-7l2 2m2 7l7 7m-7-3l3 3m1-7l3 3",
  play: "M6 3l14 9-14 9z",
  pause: "M7 4v16m10-16v16",
  start: "M5 5v14M19 5L8 12l11 7z",
  end: "M19 5v14M5 5l11 7-11 7z",
  loop: "M18 2l4 4-4 4m4-4H7Q2 6 2 11m4 11l-4-4 4-4m-4 4h15q5 0 5-5",
  eye: "M1 12q11-16 22 0-11 16-22 0M9 12a3 3 0 106 0 3 3 0 10-6 0",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 018 0v3",
  unlock: "M5 10h14v11H5zM8 10V7a4 4 0 018 0",
  watch: "M4 14a8 8 0 1016 0 8 8 0 10-16 0M12 6V2M9 2h6M12 10v5l3 1m2-8l2-2",
  key: "M12 3l9 9-9 9-9-9z",
  fx: "M3 20q4 3 6-8l1-6q1-5 5-3M5 10h10m-2 3l8 8m0-8l-8 8",
  timeline: "M3 5h7v4H3zm4 9h14v4H7zm7-9h7m-5-3v20",
  curve: "M3 3v18h18M5 16C16 16 8 6 20 6",
  nodes: "M2 4h6v6H2zM16 14h6v6h-6zM8 7c8 0 0 10 8 10",
  search: "M3 10a7 7 0 1014 0 7 7 0 10-14 0M15 15l6 6",
  trash: "M3 6h18m-15 0l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7",
  link: "M9 15l6-6M8 10l-4 4a4 4 0 006 6l4-4m2-2l4-4a4 4 0 00-6-6l-4 4",
  settings:
    "M3 6h4m5 0h9M3 17h9m5 0h4M7 6a2.5 2.5 0 105 0 2.5 2.5 0 10-5 0m5 11a2.5 2.5 0 105 0 2.5 2.5 0 10-5 0",
  layers: "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5m-20 5l10 5 10-5",
  motion: "M7 12a7 7 0 1014 0 7 7 0 10-14 0M2 7h4m-5 5h3m-2 5h4",
  mask: "M2 7V3h5m10 0h5v4M2 17v4h5m10 0h5v-4M6 12a6 6 0 1012 0 6 6 0 10-12 0",
};
const ic = (i, style = "") =>
    '<svg viewBox="0 0 24 24" style="' +
    style +
    '" ' +
    (i == "play" || i == "select" ? 'fill="currentColor"'.replace("fill", "data-fill") : "") +
    "><path " +
    (i == "play" || i == "select" ? 'fill="currentColor"' : "") +
    ' d="' +
    icons[i] +
    '"/></svg>',
  esc = (s) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll('"', "&quot;"),
  flex = '<span class="flex"></span>',
  sep = '<span class="sep"></span>',
  btn = (i, title, cmd, cl = "square", label = "") =>
    `<button class="${cl}" title="${title}" onclick="${cmd}">${i ? ic(i) : ""}${label}</button>`,
  tab = (i, name, cmd = "", on = true) =>
    `<div class="tab ${on ? "sel" : ""}" onclick="${cmd}">${i ? ic(i) : ""}${name}</div>`,
  opts = (arr, v) =>
    Object.entries(Array.isArray(arr) ? Object.fromEntries(arr.map((x) => [x, x])) : arr)
      .map(([k, b]) => `<option value="${esc(k)}" ${k == v ? "selected" : ""}>${esc(b)}</option>`)
      .join(""),
  drop = (arr, v, cmd, cl = "flex") => `<select class="${cl}" onchange="${cmd}">${opts(arr, v)}</select>`;
let toastTimer,
  fxTab = false,
  projectTab = false,
  muted = false,
  fold = {},
  savedScroll = 0;
function toast(s) {
  clearTimeout(toastTimer);
  $("#toast").textContent = s;
  $("#toast").style.display = "block";
  toastTimer = setTimeout(() => ($("#toast").style.display = "none"), 2400);
}
function menu(e, list) {
  let m = $("#menu");
  m.innerHTML = list
    .map((v, i) =>
      v
        ? `<button>${v[3] ? ic(v[3]) : ""}${esc(v[0])}${flex}<span class="mono mut">${v[2] || ""}</span></button>`
        : "<hr>",
    )
    .join("");
  m.style.display = "block";
  [...m.children].forEach(
    (a, i) =>
      (a.onclick = () => {
        m.style.display = "none";
        list[i]?.[1](e);
      }),
  );
  let z = uiScale();
  m.style.left = clamp(e.clientX / z, 4, innerWidth / z - m.offsetWidth - 5) + "px";
  m.style.top = clamp(e.clientY / z + 6, 4, innerHeight / z - m.offsetHeight - 6) + "px";
}
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest("#menu")) $("#menu").style.display = "none";
});
function dialog(title, body, ok) {
  let d = $("dialog");
  d.innerHTML = `<h3>${title}</h3>${body}<div class="line gap" style="margin-top:17px">${flex}${btn("", "关闭", "this.closest('dialog').close()", "", "关闭")}${ok ? '<button class="primary">确定</button>' : ""}</div>`;
  if (ok)
    d.querySelector(".primary").onclick = () => {
      d.close();
      ok();
    };
  d.showModal();
}
const tools = {
    select: "选择 V",
    hand: "平移视图 H",
    rotate: "旋转 R",
    anchor: "锚点 Y",
    rect: "矩形 Q",
    ellipse: "椭圆",
    pen: "钢笔 G · 单击起点闭合，回车结束",
    text: "文字 T",
    pin: "添加图钉",
    mask: "绘制蒙版",
  },
  fxNames = { glow: "发光", blur: "高斯模糊", shadow: "投影", hsl: "色相 / 饱和度" },
  ops = {
    trim: "修剪路径",
    repeat: "重复器",
    union: "并集",
    diff: "差集",
    intersect: "交集",
    morph: "路径形变",
  };
function shell() {
  $("#head").innerHTML =
    `<div class="brand"><svg viewBox="0 0 32 28" style="stroke:none;fill:var(--a)"><path d="M0 24L11 4H18L7 24ZM11 24L22 4H29L18 24ZM22 24L28 13L32 24Z"/></svg>Motive</div>` +
    ["文件", "编辑", "合成", "图层", "动画", "视图", "帮助"]
      .map((a, i) => btn("", a, "topMenu(event," + i + ")", "", a))
      .join("") +
    `<button class="file" onclick="renameProject()">${ic("file")}${esc(P.name)}<span class="mut">.mtv</span></button>` +
    flex +
    btn("folder", "打开工程", "openFile()", "", "打开") +
    sep +
    btn("save", "保存工程 Ctrl+S", "save()", "primary", "保存工程");
  $("#tools").innerHTML =
    btn("undo", "撤销 Ctrl+Z", "restore()") +
    btn("redo", "重做 Ctrl+Shift+Z", "restore(false)") +
    sep +
    Object.keys(tools)
      .map(
        (i) =>
          (["rect", "pin"].includes(i) ? sep : "") +
          btn(i, tools[i], "setTool('" + i + "')", "square " + (tool == i ? "on" : "")),
      )
      .join("") +
    sep +
    btn("plus", "新建图层", "addMenu(event)", "border", "新建图层 " + ic("down")) +
    flex +
    btn("snap", "吸附", "snap=!snap;shell()", snap ? "on" : "mut", "吸附") +
    sep +
    btn("layout", "工作区", "topMenu(event,5)", "", "标准工作区 " + ic("down"));
  $("#viewbar").innerHTML =
    tab("comp", esc(C.name), "compSettings()") +
    flex +
    drop(
      { active: "活动摄像机", front: "正视图", top: "顶视图", side: "右视图", iso: "等距视图" },
      cameraMode,
      "cameraMode=this.value;helpers=true;draw()",
      "cameraMode",
    ) +
    sep +
    '<span class="mono wide">' +
    C.w +
    " × " +
    C.h +
    "</span>" +
    sep +
    btn("settings", "合成设置", "compSettings()", "small");
  $("#controls").innerHTML =
    btn(
      "",
      "缩放",
      "zoomMenu(event)",
      "box mono",
      zoom == 1 ? "适应 " + ic("down") : Math.round(zoom * 100) + "%",
    ) +
    btn("grid", "网格", "grid=!grid;shell();guides()", "square " + (grid ? "on" : "")) +
    btn(
      "mask",
      "显示图层控件 Ctrl+H",
      "helpers=!helpers;shell();guides()",
      "square " + (helpers ? "on" : ""),
    ) +
    btn("alpha", "透明网格", "alpha=!alpha;layout()", "square wide " + (alpha ? "on" : "")) +
    `<div class="playback">${btn("start", "工作区起点", "seek(C.work[0])")}${btn("prev", "上一帧", "step(-1)")}<button id="play" title="播放 / 暂停  Space" onclick="play()">${ic(playing ? "pause" : "play")}</button>${btn("right", "下一帧", "step(1)")}${btn("end", "工作区末帧", "seek(C.work[1]-1/C.fps)")}${btn("loop", "循环", "loop=!loop;shell()", "square " + (loop ? "on" : ""))}</div>` +
    flex +
    drop({ 1: "完整", 0.5: "二分之一", 0.25: "四分之一" }, ratio, "ratio=+this.value;draw()", "mono wide") +
    '<div class="levels wide" title="音色电平"><i></i><i></i></div>' +
    btn(muted ? "mute" : "sound", "声音", "muted=!muted;audioSync();shell()") +
    btn("fit", "最大化画布", "maximize()");
}
function project() {
  let a = $("#left"),
    sc = $("#tree")?.scrollTop || 0;
  a.innerHTML = `<div class="panel"><div class="bar">${tab("folder", "项目")}${flex}${btn("plus", "新建合成", "compSettings(true)", "small")}${btn("more", "文件", "topMenu(event,0)", "small")}</div>
<div class="meta"><canvas id="thumb" width="280" height="158"></canvas><div class="flex nowrap"><div style="margin-bottom:4px">${esc(C.name)}</div><div class="mono">${C.w} × ${C.h}<br>${C.d.toFixed(2)} s · ${C.fps} fps</div></div></div>
<div class="line tiny mut" style="height:23px;padding:0 13px;background:#292a30">名称${flex}类型</div>
<div id="tree" class="scroll">${P.comps.map((c) => `<div class="item ${c == C ? "selected" : ""}" onclick="switchComp('${c.id}')" oncontextmenu="compMenu(event,'${c.id}')">${ic("comp", "color:#85b5ee")}<span class="flex">${esc(c.name)}</span><span class="tiny mut">合成</span></div>`).join("")}
<div class="item" onclick="projectTab=!projectTab;project();draw()">${ic(projectTab ? "right" : "down", "width:12px")}${ic("folder", "color:#e4ad68")}图层源${flex}<span class="mono">${C.layers.length}</span></div>
${
  projectTab
    ? ""
    : C.layers
        .slice()
        .sort((l, b) => Number(!l.three) - Number(!b.three))
        .map(
          (l) =>
            `<div class="item" style="padding-left:31px" onclick="selectLayer('${l.id}',event)">${ic(l.type, "color:" + colors[l.type])}<span class="flex">${esc(l.name)}</span><span class="tiny mut">${types[l.type]}</span></div>`,
        )
        .join("")
}</div>
<div class="line projectFoot">${btn("comp", "新建合成", "compSettings(true)")}${btn("folder", "打开工程", "openFile()")}${flex}${btn("trash", "删除当前合成", "removeComp()")}</div></div>
<div class="panel"><div class="bar">${tab("fx", "效果和预设")}${flex}${btn("more", "添加效果", "fxMenu(event)", "small")}</div><div class="search">${ic("search")}<input placeholder="搜索效果和预设" oninput="$$('.fx').forEach(b=>b.hidden=!b.innerText.includes(this.value))"></div><div class="scroll">
${Object.entries({ ...fxNames, ...ops })
  .map(
    ([k, n]) =>
      `<div class="fx" draggable="true" ondragstart="event.dataTransfer.setData('text/fx','${k}')" onclick="addFx('${k}')"><div class="prev ${k}"></div>${n}${flex}${ic("plus", "color:#777b87;width:14px")}</div>`,
  )
  .join("")}</div></div>`;
  $("#tree").scrollTop = sc;
}

const names = {
  position: "位置",
  anchor: "锚点",
  rotation: "旋转 Z",
  rx: "旋转 X",
  ry: "旋转 Y",
  scale: "缩放",
  opacity: "不透明度",
  size: "尺寸",
  radius: "圆角",
  fill: "基础色",
  stroke: "描边颜色",
  line: "描边宽度",
  depth: "挤出深度",
  bevel: "倒角",
  metal: "金属度",
  rough: "粗糙度",
  emission: "自发光",
  color: "颜色",
  grain: "表面纹理",
  write: "书写进度",
  bend: "弯曲",
  twist: "扭转",
  font: "字号",
  leading: "行距",
  spacing: "字距",
  aStart: "起点",
  aEnd: "终点",
  offset: "偏移",
  soft: "软边",
  aPos: "字符位置",
  aScale: "字符缩放",
  aRot: "字符旋转",
  aAlpha: "不透明度",
  intensity: "强度",
  target: "目标点",
  fov: "视角",
  focus: "对焦距离",
  aperture: "光圈",
  range: "影响半径",
  strength: "强度",
  frequency: "频率",
  rate: "发射速率",
  speed: "初速度",
  life: "寿命",
  drag: "阻力",
  seed: "随机种子",
  gravity: "重力",
  force: "方向力",
  direction: "发射方向",
  spread: "扩散",
  origin:'发射偏移',
  pSize: "初始大小",
  pEnd: "最终大小",
  pColor: "初始颜色",
  pLast: "最终颜色",
  pAlpha: "最终透明度",
  bounce: "反弹",
  friction: "摩擦",
  trail: "拖尾长度",
  width: "宽度",
  trailColor: "尾迹颜色",
  fade: "消退",
  burst: "次级发射",
  hitColor: "碰撞颜色",
  hitLife: "寿命比例",
  gain: "音量",
  hz: "频率",
  decay: "衰减",
  density: "密度",
  remap: "源时间",
  glow: "光晕半径",
  power: "增益",
  blur: "模糊半径",
  x: "X 偏移",
  y: "Y 偏移",
  hue: "色相",
  sat: "饱和度",
  bright: "亮度",
  count: "数量",
  move: "位移",
  turn: "旋转",
  factor: "缩放",
  from: "起点",
  to: "终点",
  mix: "混合比例",
  pin: "图钉位置",
  number: "数值",
  path: "路径",
};
const pname = (k) => names[k] || names[k.slice(10)] || "路径",
  limits = {
    metal: 100,
    rough: 100,
    grain: 100,
    opacity: 100,
    emission: 150,
    write: 100,
    bevel: 50,
    depth: 300,
    bounce: 100,
    friction: 100,
    power: 100,
    soft: 100,
    aAlpha: 100,
    aStart: 100,
    aEnd: 100,
    gain: 100,
    from: 100,
    to: 100,
    mix: 100,
  };
function section(title, html, open = true, controls = "") {
  let k = esc(title);
  return `<details ${(fold[title] ?? open) ? "open" : ""} ontoggle="fold[this.dataset.k]=this.open" data-k="${k}"><summary>${ic("right")}${k}${flex}${controls}</summary><div class="inner">${html}</div></details>`;
}
function option(n, html) {
  return '<div class="row"><div class="label" style="padding-left:7px">' + n + "</div>" + html + "</div>";
}
function group(l, k, label) {
  let v = val(l, k),
    keyed = l.keys[k]?.length > 0,
    expr = l.expr[k] != null,
    name = names[k] ? k : k.slice(10),
    max = limits[name],
    color = typeof v == "string",
    handle = "data-p='" + k + "'",
    control = (x, i) =>
      `<div class="unit" ${handle} data-i="${i}" onpointerdown="numberDrag(event,this)">${i >= 0 ? '<i style="color:' + ["#ed8184", "#74cfa0", "#83aeff"][i] + '">' + "XYZ"[i] + "</i>" : ""}<span class="num">${fmt(x)}</span></div>`;
  return (
    `<div title="${k}" class="row ${keyed ? "keyed" : ""}">${btn("watch", "开关关键帧 · Alt 点击添加表达式", "toggleKey('" + k + "',event)", "small " + (keyed ? "on" : "dim"))}<div class="label" onclick="focusProp('${k}')">${label || pname(k)}</div><div class="field">${color ? `<input type="color" value="${v}" ${handle} oninput="changeColor(this)" onchange="refresh()"><span class="mono mut">${v.toUpperCase()}</span>` : Array.isArray(v) ? (Array.isArray(v[0]) ? btn("pen", "编辑路径", "setTool('select');helpers=true;guides()", "", "编辑路径") : v.map(control).join("")) : max ? '<div class="range" ' + handle + ' data-max="' + max + '" style="--v:' + clamp(v / max) * 100 + '%" onpointerdown="slide(event,this)"></div><div style="width:46px">' + control(v, -1) + "</div>" : control(v, -1)}</div>${btn("", "表达式", "makeExpr('" + k + "')", "fxbtn " + (expr ? "on" : ""), "ƒx")}</div>` +
    (expr
      ? `<div class="expr"><div class="line"><span class="mono mut">${k}</span>${flex}<button class="tiny" onclick="exprMenu(event,'${k}')">插入表达式 ${ic("down")}</button></div><textarea data-code="${k}" spellcheck="false" onchange="history();sel().expr['${k}']=this.value;refresh()">${esc(l.expr[k])}</textarea><div class="error">${esc(errors[l.id + k] || "")}</div></div>`
      : "")
  );
}
const fmt = (x) => (typeof x == "number" ? +x.toFixed(2) : x);
function layerList(l, test = () => true) {
  return {
    "": "无",
    ...Object.fromEntries(linked(C).filter((z) => z != l && test(z)).map((z) => [z.id, (C.layers.includes(z)?"":owner(z).name+" / ")+z.name])),
  };
}
function inspect(keep = true) {
  let sc = keep ? $("#ins")?.scrollTop || 0 : 0,
    l = sel(),
    a = $("#right"),
    html = "";
  a.innerHTML =
    '<div class="bar">' +
    tab("settings", "属性", "fxTab=false;inspect(false)", !fxTab) +
    tab("fx", "效果控件", "fxTab=true;inspect(false)", fxTab) +
    flex +
    btn("more", "图层选项", "layerMenu(event)", "small") +
    '</div><div id="ins"></div>';
  if (!l) {
    $("#ins").innerHTML =
      '<div class="pad mut">未选择图层</div>' +
      section(
        "合成信息",
        Object.entries({
          名称: C.name,
          尺寸: C.w + " × " + C.h,
          帧率: C.fps,
          时长: C.d + " s",
          图层: C.layers.length,
        })
          .map(([a, b]) => option(a, esc(b)))
          .join("") + btn("settings", "合成设置", "compSettings()", "border", "合成设置"),
      );
    return;
  }
  let rows = (s, id = "") =>
      s
        .split(" ")
        .filter(Boolean)
        .map((k) => group(l, id + k))
        .join(""),
    choose = (k, n, arr) => option(n, drop(arr, l[k], "edit('" + k + "',this.value)")),
    check = (k, n) =>
      option(n, `<input type="checkbox" ${l[k] ? "checked" : ""} onchange="edit('${k}',this.checked)">`),
    geo = ["shape", "text", "solid"].includes(l.type),
    extra = (list, i) =>
      ["eye", "prev", "right", "trash"]
        .map((k, j) =>
          btn(
            k,
            ["启用 / 禁用", "上移", "下移", "移除"][j],
            `event.preventDefault();modify('${list}',${i},${j})`,
            "small " + (!j && l[list][i].on === false ? "dim" : ""),
          ),
        )
        .join(""),
    source = (k, n) =>
      choose(
        k,
        n,
        layerList(l, (b) => ["shape", "text", "solid"].includes(b.type)),
      );
  html += `<div class="layerTitle line"><div class="badge" style="color:${colors[l.type]};background:${colors[l.type]}1f">${ic(l.type)}</div><input value="${esc(l.name)}" onchange="edit('name',this.value)" class="flex"><span class="tag">${S.length > 1 ? S.length + " 个图层" : is3(l) ? "3D" : types[l.type]}</span>${btn("lock", "锁定", "edit('lock',!sel().lock)", "small " + (l.lock ? "on" : "dim"))}</div>`;
  if (S.length > 1)
    html += `<div class="line gap pad">${btn("comp", "预合成", "precompose()", "border", "预合成")}${btn("", "复制", "duplicate()", "border", "复制")}${btn("trash", "删除", "window.remove()")}</div>`;
  if (fxTab) {
    html +=
      section("效果堆栈", btn("plus", "添加效果", "fxMenu(event)", "border", "添加效果")) +
      l.effects
        .map((f, i) =>
          section(
            fxNames[f.type] + " " + (i + 1),
            rows(
              { glow: "glow power", blur: "blur", shadow: "x y blur color opacity", hsl: "hue sat bright" }[
                f.type
              ],
              f.id,
            ),
            true,
            extra("effects", i),
          ),
        )
        .join("");
  } else {
    if (l.type == "text")
      html += section(
        "文字",
        option(
          "源文本",
          `<textarea class="flex" oninput="sourceText(this)" onchange="refresh()">${esc(l.text)}</textarea>`,
        ) +
          option(
            "字体",
            '<span title="支持常用汉字、拉丁文及标点，缺字显示问号" class="mut tiny">思源宋体 Heavy · 13,686 字形</span>',
          ) +
          (Array.from(l.text).some((c) => c != "\n" && !fonts[c])
            ? '<div class="tiny error">字库未覆盖 ' +
              esc(
                Array.from(l.text)
                  .filter((c) => c != "\n" && !fonts[c])
                  .join(""),
              ) +
              "</div>"
            : "") +
          rows("font write"),
      );
    if (geo && is3(l))
      html += section(
        "几何与材质",
        rows("depth bevel fill metal rough emission grain color") +
          check("cast", "投射阴影") +
          check("receive", "接收阴影"),
      );
    html += section(
      "变换",
      rows("position scale " + (is3(l) ? "rx ry " : "") + "rotation opacity anchor") +
        choose("parent", "父级", layerList(l)),
    );
    if (geo) {
      if (l.type == "text")
        html += section(
          "段落与动画器",
          rows("leading spacing") +
            choose("align", "对齐", ["左对齐", "居中", "右对齐"]) +
            choose("anim", "范围", ["字", "词", "行"]) +
            rows("aStart aEnd offset soft aPos aRot aScale aAlpha"),
          false,
        );
      html += section(
        "轮廓",
        check("three", "三维挤出") +
          (l.type == "text"
            ? btn("pen", "生成路径", "convertText()", "border", "转换为形状路径")
            : choose("shape", "形状", { rect: "矩形", ellipse: "椭圆", path: "自由路径" }) +
              (l.shape == "path"
                ? l.paths
                    .map(
                      (p, i) =>
                        group(l, p.id, "轮廓 " + (i + 1)) +
                        option(
                          "闭合",
                          `<input type="checkbox" ${p.closed ? "checked" : ""} onchange="history();sel().paths[${i}].closed=this.checked;refresh()">`,
                        ),
                    )
                    .join("") + btn("pen", "新轮廓", "setTool('pen')", "border", "添加轮廓")
                : rows("size radius"))) +
          (is3(l) ? "" : check("filled", "填充") + rows("fill line stroke")) +
          btn("plus", "添加操作", "opMenu(event)", "border", "添加形状操作"),
      );
      html += l.ops
        .map((o, i) =>
          section(
            ops[o.type] + " " + (i + 1),
            ["trim", "repeat"].includes(o.type)
              ? rows(o.type == "trim" ? "from to offset" : "count move turn factor", o.id)
              : option(
                  "运算对象",
                  drop(layerList(l), o.source, `history();sel().ops[${i}].source=this.value;refresh()`),
                ) + rows("mix", o.id),
            true,
            extra("ops", i),
          ),
        )
        .join("");
      html +=
        section(
          "几何变形",
          check("showMesh", "三角网格") +
            rows("bend twist") +
            btn("pin", "添加图钉", "setTool('pin')", "border", "放置图钉"),
        ) +
        l.pins
          .map((z, i) =>
            section(
              "图钉 " + (i + 1),
              rows("pin turn factor range", z.id),
              false,
              btn("trash", "删除", `modify('pins',${i},3)`, "small"),
            ),
          )
          .join("");
    }
    if (l.type == "camera") html += section("摄像机选项", rows("target fov focus aperture"));
    if (l.type == "light")
      html += section(
        "灯光",
        choose("light", "类型", ["点光源", "平行光"]) +
          rows("intensity color target") +
          check("cast", "投射阴影"),
      );
    if (l.type == "texture")
      html += section(
        "程序纹理",
        choose("pattern", "图案", ["云雾", "星盘"]) + rows("fill stroke seed density"),
      );
    if (l.type == "field")
      html += section(
        "场设置",
        choose("field", "类型", ["距离衰减", "噪声", "旋涡"]) + rows("range strength frequency"),
      );
    if (l.type == "particle")
      html +=
        section(
          "粒子发射器",
          choose("emit", "发射类型", emissionTypes) +
            source("source", "几何源") +
            check("normal", "沿法线") +
            btn("plus", "共用此系统的外观、力场和碰撞", "addEmitter()", "border", "新增发射器") +
            rows("rate speed life drag seed direction spread gravity force"),
        ) +
        (l.emitters||[]).map((e,i)=>section("发射器 "+(i+2),
          option("发射类型",drop(emissionTypes,e.emit,`history();sel().emitters[${i}].emit=this.value;refresh()`))+
          option("几何源",drop(layerList(l,z=>["shape","text","solid"].includes(z.type)),e.source,`history();sel().emitters[${i}].source=this.value;refresh()`))+
          option("沿法线",`<input type="checkbox" ${e.normal?"checked":""} onchange="history();sel().emitters[${i}].normal=this.checked;refresh()">`)+
          rows("origin rate speed life seed direction spread",e.id),true,extra("emitters",i))).join("")+
        section("粒子外观与拖尾", rows("pSize pEnd pColor pLast pAlpha trail width trailColor fade")) +
        section(
          "碰撞与事件",
          source("collider", "碰撞对象") + rows("bounce friction hitColor hitLife burst"),
        );
    if (geo || l.type == "particle")
      html += section(
        "空间场",
        linked(C)
          .filter((a) => a.type == "field")
          .map((a) =>
            option(
              esc(a.name),
              `<input type="checkbox" ${l.fields.includes(a.id) ? "checked" : ""} onchange="edit('fields',this.checked?[...sel().fields,'${a.id}']:sel().fields.filter(b=>b!='${a.id}'))">`,
            ),
          )
          .join("") + btn("plus", "添加场", "addField()", "border", "创建并绑定场"),
      );
    if (l.type == "sound")
      html += section(
        "合成音色",
        choose("tone", "波形", ["正弦", "三角", "方波", "钟鸣", "噪声"]) +
          rows("gain hz decay") +
          notePanel(l),
      );
    if (l.type == "comp")
      html += section(
        "时间重映射",
        (l.stack?check("collapse","原位合成"):"")+
          check("remapped", "启用") +
          rows("remap") +
          '<div class="line gap">'+[["normal","原速"],["double","倍速"],["reverse","倒放"],["freeze","定格"]].map(([k,n])=>btn("",n,"retime('"+k+"')","border",n)).join("")+'</div>'+
          btn("comp", "打开", "switchComp(sel().ref)", "border", "打开源合成"),
      );
    html +=
      section(
        "混合与遮罩",
        choose("blend", "混合模式", blends) +
          check("motion", "运动模糊") +
          choose("matte", "轨道遮罩", layerList(l)) +
          choose("channel", "通道", ["Alpha", "反转 Alpha", "亮度", "反转亮度"]) +
          btn("plus", "新蒙版", "maskMenu(event)", "border", "添加蒙版"),
      ) +
      l.masks
        .map((m, i) =>
          section(
            "蒙版 " + (i + 1),
            option(
              "反转",
              `<input type="checkbox" ${m.invert ? "checked" : ""} onchange="history();sel().masks[${i}].invert=this.checked;refresh()">`,
            ) + rows((m.type == "path" ? "path" : "size") + " move blur", m.id),
            true,
            btn("trash", "删除", `modify('masks',${i},3)`, "small"),
          ),
        )
        .join("");
  }
  $("#ins").innerHTML = html;
  $("#ins").scrollTop = sc;
}
const blends = {
  "source-over": "正常",
  lighter: "相加",
  screen: "滤色",
  multiply: "正片叠底",
  overlay: "叠加",
};
function syncProps() {
  let l = sel();
  if (!l) return;
  for (let a of $$("#ins [data-p],.node [data-p]")) {
    let v = val(l, a.dataset.p),
      i = +a.dataset.i;
    if (a.type == "color") {
      a.value = v;
      a.nextElementSibling.textContent = v.toUpperCase();
    } else if (a.dataset.max) a.style.setProperty("--v", clamp(v / a.dataset.max) * 100 + "%");
    else a.querySelector("span").textContent = fmt(i < 0 ? v : v[i]);
  }
}
const emissionTypes=["点","曲线","表面","局部表面","书写前沿"]
function addEmitter(){
 let l=sel();if(!l||l.lock)return
 history()
 let id=uid();l.emitters??=[]
 l.emitters.push({id,on:true,emit:"点"})
 for(let k of ["rate","speed","life","seed","direction","spread"])l.p[id+k]=clone(val(l,k))
 l.p[id+"seed"]+=l.emitters.length*13;l.p[id+"origin"]=[180*l.emitters.length,0,0]
 prop=id+"origin";helpers=true;refresh()
 let a=$('#ins [data-p="'+prop+'"]');a?.scrollIntoView({block:"center"})
}
