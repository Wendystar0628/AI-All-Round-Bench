import * as T from "./lib/three.module.min.js";
import {
  blank,
  composition,
  sampleProject,
  activeCamera,
  layer,
  active,
  copy,
  id,
  types,
  colors,
  clamp,
  formatTime,
  val,
  keyed,
  key,
  addNode,
  errors,
} from "./model.js";
import { world } from "./simulation.js";
import { refreshFont, outlines } from "./geometry.js";
import { Preview } from "./render.js";
import { Synth } from "./audio.js";
import { ic } from "./icons.js";
import { inspector } from "./inspector.js";
import { timeline } from "./timeline.js";
import { direct } from "./direct.js";
const $ = (q) => document.querySelector(q),
  esc = (s) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
const A = {
  p: sampleProject(),
  t: 10.97,
  selected: [],
  tab: "timeline",
  ins: "props",
  tool: "pointer",
  guide: false,
  grid: false,
  snap: true,
  loop: true,
  zoom: 1,
  zoomTime: 1,
  play: false,
  poster: true,
  exp: false,
  prop: "depth",
  keySel: new Set(),
  expanded: new Set(),
  dirty: false,
  $,
  ic,
  esc,
  get c() {
    return active(this.p);
  },
  get l() {
    return this.c.layers.find((l) => l.id === this.selected[0]);
  },
  v(l, p, t = this.t) {
    return val(this.c, l, p, t);
  },
  notify,
  begin,
  edit,
  refresh,
  draw,
  tick,
  scrub,
  popup,
  dialog,
  select,
  act,
  add,
  chooseTab,
  changeTool,
  closePopup,
  step,
  propChange,
  reparent,
};
const synth = new Synth(),
  history = [],
  future = [],
  fold = { comp: true, source: false, audio: false };
let preview,
  raf = 0,
  anchorTime = 0,
  anchorWall = 0,
  toastTimer,
  resetView = false;
A.selected = [A.c.layers.find((l) => l.nodes.length).id];
A.synth = synth;
function notify(msg) {
  $("#toast").textContent = msg;
  $("#toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("#toast").classList.remove("show"), 2100);
}
function snapshot() {
  return JSON.stringify({
    project: A.p,
    selected: A.selected,
    time: A.t,
    prop: A.prop,
    tab: A.tab,
  });
}
function begin() {
  if (A.exp) return;
  let snap = snapshot();
  if (history.at(-1) !== snap) history.push(snap);
  if (history.length > 80) history.shift();
  future.length = 0;
  A.dirty = true;
}
function edit(fn) {
  begin();
  fn();
  refresh(true);
}
function propChange(l, p, v) {
  if (!l || l.locked) return;
  keyed(l, p, A.t, v);
  if (A.selected.includes(l.id))
    for (let a of A.c.layers) {
      if (
        a !== l &&
        A.selected.includes(a.id) &&
        !a.locked &&
        (a.type === l.type ||
          [
            "x",
            "y",
            "z",
            "rx",
            "ry",
            "rz",
            "sx",
            "sy",
            "sz",
            "opacity",
          ].includes(p))
      )
        keyed(a, p, A.t, v);
    }
  A.prop = p;
}
function select(ids) {
  A.selected = (Array.isArray(ids) ? ids : [ids]).filter((id) =>
    A.c.layers.some((l) => l.id === id),
  );
  A.keySel.clear();
  let l = A.l;
  if (l && !(A.prop in l.props)) A.prop = "x";
  refresh(false, false);
}
function restore(dir) {
  let a = dir ? future : history,
    b = dir ? history : future;
  if (!a.length) return;
  stop();
  b.push(snapshot());
  let prev = JSON.parse(a.pop());
  A.p = prev.project;
  A.selected = prev.selected.filter((id) =>
    A.c.layers.some((l) => l.id === id),
  );
  A.t = clamp(prev.time, 0, A.c.duration);
  A.prop = prev.prop;
  A.keySel.clear();
  A.dirty = true;
  refresh(true);
  chooseTab(prev.tab);
  notify(dir ? "已重做" : "已撤销");
}
function closePopup() {
  $("#popup").hidden = true;
}
function popup(x, y, items) {
  let el = $("#popup");
  el.innerHTML = items
    .map((a, i) =>
      !a
        ? "<hr>"
        : '<button data-idx="' +
          i +
          '">' +
          (a[2] ? ic(a[2]) : "") +
          esc(a[0]) +
          (a[3] ? "<small>" + esc(a[3]) + "</small>" : "") +
          "</button>",
    )
    .join("");
  el.hidden = false;
  el.style.left = Math.min(x, innerWidth - el.offsetWidth - 6) + "px";
  el.style.top =
    Math.max(4, Math.min(y, innerHeight - el.offsetHeight - 5)) + "px";
  el.onclick = (e) => {
    let b = e.target.closest("[data-idx]");
    if (!b) return;
    closePopup();
    items[+b.dataset.idx][1]();
  };
}
function dialog(title, html, ok, label = "确定") {
  stop();
  let el = $("#modal");
  el.innerHTML =
    '<form class="dialog"><h3>' +
    esc(title) +
    "</h3>" +
    html +
    '<div class="dlgactions"><button type="button" data-cancel>取消</button><button class="primary">' +
    label +
    "</button></div></form>";
  el.hidden = false;
  el.querySelector("[data-cancel]").onclick = () => (el.hidden = true);
  el.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    let data = Object.fromEntries(new FormData(e.target));
    try {
      let r = ok(data);
      if (r !== false) el.hidden = true;
    } catch (err) {
      notify(err.message);
    }
  };
  setTimeout(
    () =>
      el.querySelector("input:not([type=checkbox]),textarea,select")?.focus(),
    20,
  );
}
function field(label, n, v, type = "text", extra = "") {
  return (
    "<label>" +
    label +
    '<input name="' +
    n +
    '" type="' +
    type +
    '" value="' +
    esc(v) +
    '" ' +
    extra +
    "></label>"
  );
}
function compSettings(make = false) {
  let c = make
    ? composition("合成 " + String(A.p.comps.length + 1).padStart(2, "0"))
    : A.c;
  dialog(
    make ? "新建合成" : "合成设置",
    field("合成名称", "name", c.name) +
      field("宽度（像素）", "w", c.w, "number", 'min="16" max="16000"') +
      field("高度（像素）", "h", c.h, "number", 'min="16" max="16000"') +
      field("帧率", "fps", c.fps, "number", 'min="1" max="240"') +
      field(
        "时长（秒）",
        "duration",
        c.duration,
        "number",
        'min=".1" step="any"',
      ) +
      field("工作区起点", "ws", c.ws, "number", 'min="0" step="any"') +
      field("工作区终点", "we", c.we, "number", 'min=".1" step="any"') +
      field("背景颜色", "bg", c.bg, "color") +
      '<label>透明背景<input type="checkbox" name="alpha" ' +
      (c.transparent ? "checked" : "") +
      '></label><label>合成运动模糊<input type="checkbox" name="motion" ' +
      (c.motion ? "checked" : "") +
      "></label>" +
      field("快门角度", "shutter", c.shutter, "number") +
      field("快门相位", "phase", c.phase, "number") +
      "<details><summary>画幅题签与章节</summary>" +
      field("题签", "titleCard", c.titleCard || "") +
      '<textarea name="chapters" placeholder="秒数 | 章节 | 英文">' +
      esc(
        (c.chapters || [])
          .map((k) => [k.t, k.name, k.en].join(" | "))
          .join("\n"),
      ) +
      "</textarea></details>",
    (d) =>
      edit(() => {
        for (let p of [
          "w",
          "h",
          "fps",
          "duration",
          "ws",
          "we",
          "shutter",
          "phase",
        ])
          c[p] = +d[p];
        c.we = clamp(c.we, 0.01, c.duration);
        c.ws = clamp(c.ws, 0, c.we - 0.01);
        c.name = d.name;
        c.titleCard = d.titleCard;
        c.chapters = d.chapters
          .split(/\n/)
          .filter(Boolean)
          .map((s) => s.split("|").map((x) => x.trim()))
          .filter((a) => a.length >= 2 && isFinite(+a[0]))
          .map((a) => ({ t: +a[0], name: a[1], en: a[2] || "" }))
          .sort((a, b) => a.t - b.t);
        c.bg = d.bg;
        c.transparent = !!d.alpha;
        c.motion = !!d.motion;
        if (make) {
          A.p.comps.push(c);
          A.p.active = c.id;
          A.selected = [];
          A.t = 0;
        }
        A.t = clamp(A.t, 0, c.duration);
      }),
  );
}
function newProject(sample) {
  if (A.dirty) {
    dialog(
      sample ? "重新载入示例" : "新建空工程",
      "<p>当前工程可通过撤销恢复。</p>",
      () => replaceProject(sample ? sampleProject() : blank(), sample),
      "继续",
    );
  } else replaceProject(sample ? sampleProject() : blank(), sample);
}
function replaceProject(p, sample = false) {
  stop();
  begin();
  A.p = p;
  A.poster = sample;
  A.t = sample ? 10.97 : p.view?.time || 0;
  A.keySel.clear();
  A.selected = [
    (A.c.layers.find((l) => l.nodes?.length) || A.c.layers[0])?.id,
  ].filter(Boolean);
  if (p.view?.selection)
    A.selected = p.view.selection.filter((k) =>
      A.c.layers.some((l) => l.id === k),
    );
  A.dirty = false;
  A.zoomTime = 1;
  refresh(true);
  chooseTab(p.view?.tab || "timeline");
}
function save() {
  let a = document.createElement("a"),
    url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            { ...A.p, view: { time: A.t, selection: A.selected, tab: A.tab } },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
  a.href = url;
  a.download = A.p.name + ".forge.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  A.dirty = false;
  chromeLabels();
  notify("工程已保存");
}
$("#openInput").onchange = async (e) => {
  let f = e.target.files[0];
  if (!f) return;
  try {
    let p = JSON.parse(await f.text());
    if (!p.comps?.length || !p.comps.every((c) => Array.isArray(c.layers)))
      throw Error("缺少合成数据");
    for (let c of p.comps)
      c.layers = c.layers.map((l) => layer(l.type, l.name, l));
    replaceProject(p);
    notify("已打开 " + p.name);
  } catch (err) {
    notify("打开失败 · " + err.message);
  }
  e.target.value = "";
};
function add(type, opts = {}) {
  A.poster = false;
  let c = A.c,
    l = layer(
      type,
      types[type] +
        " " +
        String(1 + c.layers.filter((a) => a.type === type).length).padStart(
          2,
          "0",
        ),
      { end: c.duration, ...opts },
    );
  if (type === "text")
    Object.assign(l, {
      text: "火",
      props: { ...l.props, size: 200, heat: 0, metal: 0.1 },
    });
  if (type === "shape") {
    l.props.metal = 0.06;
    l.props.rough = 0.8;
  }
  if (type === "light") {
    l.lightType = "point";
    Object.assign(l.props, { x: -180, y: 100, z: 350, power: 3 });
  }
  if (type === "camera")
    Object.assign(l.props, {
      x: 0,
      y: -110,
      z: Math.round(c.h / 2 / Math.tan((16 * Math.PI) / 180)),
      targetZ: 0,
    });
  if (type === "particles") {
    l.source = A.l?.id || "";
    l.secondary = false;
  }
  if (type === "field") l.fieldType = "radial";
  if (type === "solid" && A.l && ["shape", "text"].includes(A.l.type)) {
    l.source = A.l.id;
    let n = addNode(l, "source", 16, 28),
      e = addNode(l, "extrude", 198, 28),
      o = addNode(l, "output", 380, 28);
    n.source = l.source;
    e.inputs.geo = n.id;
    o.inputs.geo = e.id;
  }
  if (type === "comp" && !opts.ref) {
    let candidates = A.p.comps.filter((k) => k !== c && !depends(k, c.id));
    if (!candidates.length) {
      notify("先在项目资源中新建另一个合成");
      return;
    }
    l.ref = candidates[0].id;
  }
  edit(() => {
    c.layers.unshift(l);
    A.selected = [l.id];
    A.keySel.clear();
    if (type === "shape" && opts.shape === "path") A.tool = "pen";
  });
  return l;
}
function depends(c, id, seen = []) {
  if (!c || seen.includes(c.id)) return false;
  return (
    c.id === id ||
    c.layers.some(
      (l) =>
        l.ref &&
        depends(
          A.p.comps.find((a) => a.id === l.ref),
          id,
          [...seen, c.id],
        ),
    )
  );
}
function duplicate() {
  if (!A.l) return;
  edit(() => {
    let map = new Map(A.selected.map((k) => [k, id()])),
      out = [];
    for (let l of A.c.layers) {
      if (map.has(l.id)) {
        let n = copy(l);
        n.id = map.get(l.id);
        n.name += " 副本";
        for (let ks of Object.values(n.keys)) for (let k of ks) k.id = id();
        for (let k of ["parent", "source", "collider", "field", "matte"])
          if (map.has(n[k])) n[k] = map.get(n[k]);
        for (let node of n.nodes)
          if (map.has(node.source)) node.source = map.get(node.source);
        out.push(n);
      }
      out.push(l);
    }
    A.c.layers = out;
    A.selected = [...map.values()];
  });
}
function removeLayers() {
  if (A.keySel.size) {
    A.removeKeys();
    return;
  }
  if (!A.selected.length) return;
  edit(() => {
    let del = A.selected.filter(
      (id) => !A.c.layers.find((a) => a.id === id)?.locked,
    );
    for (let l of A.c.layers) if (del.includes(l.parent)) reparent(l, "");
    A.c.layers = A.c.layers.filter((l) => !del.includes(l.id));
    A.selected = [];
  });
}
function reparent(l, parent) {
  let c = A.c,
    pa = c.layers.find((a) => a.id === parent),
    a = pa;
  while (a) {
    if (a === l) {
      notify("父级不能形成循环");
      return;
    }
    a = c.layers.find((b) => b.id === a.parent);
  }
  let curr = world(c, l, A.t),
    newParent = pa ? world(c, pa, A.t) : new T.Matrix4();
  l.parent = parent;
  let previous = l.basis;
  l.basis = null;
  let base = world(c, l, A.t);
  let local = newParent.clone().invert().multiply(base);
  l.basis = newParent
    .invert()
    .multiply(curr)
    .multiply(local.invert())
    .toArray();
}
function precomp() {
  let c = A.c,
    sel = c.layers.filter((l) => A.selected.includes(l.id) && !l.locked);
  if (!sel.length) return;
  dialog(
    "预合成所选图层",
    field(
      "合成名称",
      "name",
      "预合成 " + String(A.p.comps.length).padStart(2, "0"),
    ),
    (d) =>
      edit(() => {
        let sub = {
            ...copy(c),
            id: id(),
            name: d.name,
            layers: [],
            transparent: true,
          },
          ids = new Set(sel.map((l) => l.id));
        let ref = layer("comp", d.name, {
          ref: sub.id,
          end: c.duration,
          screenSpace: true,
          collapse: true,
        });
        let ix = Math.min(...sel.map((l) => c.layers.indexOf(l)));
        sub.layers = c.layers.map((l) => {
          let a = copy(l);
          a.helper = !ids.has(l.id);
          if (a.helper && !["light", "camera", "field"].includes(l.type))
            a.visible = false;
          return a;
        });
        let rest = c.layers.filter((l) => !ids.has(l.id));
        for (let l of sel)
          if (
            rest.some(
              (a) =>
                a.parent === l.id ||
                a.source === l.id ||
                a.field === l.id ||
                a.collider === l.id,
            )
          ) {
            let helper = copy(l);
            helper.visible = false;
            helper.proxy = true;
            rest.push(helper);
          }
        rest.splice(Math.min(ix, rest.length), 0, ref);
        c.layers = rest;
        A.p.comps.push(sub);
        A.selected = [ref.id];
      }),
  );
}
function arrange(d) {
  if (!A.l) return;
  edit(() => {
    let a = A.c.layers,
      i = a.indexOf(A.l),
      j = clamp(i + d, 0, a.length - 1);
    a.splice(j, 0, a.splice(i, 1)[0]);
  });
}
function rename() {
  if (!A.l) return;
  let l = A.l;
  dialog("重命名图层", field("名称", "name", l.name), (d) =>
    edit(() => (l.name = d.name)),
  );
}
function addMenu() {
  return Object.entries(types).map(([k, v]) => [v, () => add(k), k]);
}
function layerMenu() {
  return [
    ["重命名", rename, "file", "F2"],
    ["复制图层", duplicate, "layers", "Ctrl D"],
    ["删除图层", removeLayers, "trash", "Del"],
    null,
    ["上移一层", () => arrange(-1)],
    ["下移一层", () => arrange(1)],
    ["预合成…", precomp, "comp", "Ctrl ⇧ C"],
    ["定位源图层", () => A.l?.source && select(A.l.source), "link"],
  ];
}
function menuGroups() {
  return {
    文件: [
      ["新建空工程", () => newProject(false), "file"],
      ["打开工程…", () => $("#openInput").click(), "folder"],
      ["保存工程", save, "download", "Ctrl S"],
      null,
      ["载入锻字示例", () => newProject(true), "solid"],
    ],
    编辑: [
      ["撤销", () => restore(false), "undo", "Ctrl Z"],
      ["重做", () => restore(true), "redo", "Ctrl ⇧ Z"],
      null,
      ["复制关键帧", () => A.copyKeys?.()],
      ["粘贴关键帧", () => A.pasteKeys?.()],
      ["缓入缓出", () => A.interpolate?.("bezier"), "curve", "F9"],
    ],
    图层: [...layerMenu(), null, ...addMenu()],
    合成: [
      ["新建合成…", () => compSettings(true), "plus"],
      ["合成设置…", () => compSettings(), "settings"],
      ["预合成…", precomp, "comp"],
      [
        "设置工作区起点",
        () => edit(() => (A.c.ws = Math.min(A.t, A.c.we - 0.01))),
        null,
        "B",
      ],
      [
        "设置工作区终点",
        () => edit(() => (A.c.we = Math.max(A.t, A.c.ws + 0.01))),
        null,
        "N",
      ],
    ],
  };
}
function help() {
  dialog(
    "键盘快捷键",
    '<div class="helpkeys">' +
      [
        ["播放 / 暂停", "Space"],
        ["逐帧 / 跳关键帧", "← → / J K"],
        ["选择 / 旋转 / 缩放 / 锚点 / 钢笔", "V / R / S / Y / G"],
        ["缓入缓出", "F9"],
        ["复制 / 粘贴关键帧", "Ctrl C / V"],
        ["预合成", "Ctrl Shift C"],
        ["撤销 / 重做", "Ctrl Z / Shift Z"],
        ["设置工作区起止", "B / N"],
        ["多选图层 / 关键帧", "Shift 点击"],
        ["框选关键帧", "在轨道空白处拖动"],
        ["拉伸所选关键帧", "Alt 拖动关键帧"],
        ["编辑路径切线", "拖动路径节点的手柄"],
        ["完成自由路径", "双击 / Enter"],
        ["节点接线", "依次点击输出与输入端口"],
        ["断开连接", "点击已有连接的输入端口"],
        ["节点参数关键帧", "右键数值输入框"],
      ]
        .map(([a, b]) => "<label>" + a + "<code>" + b + "</code></label>")
        .join("") +
      "</div>",
    () => {},
    "关闭",
  );
}
function act(name, e) {
  let r = e?.currentTarget?.getBoundingClientRect?.() ||
    e?.target?.getBoundingClientRect?.() || { left: 80, bottom: 60 };
  let acts = {
    newComp: () => compSettings(true),
    addMenu: () => popup(r.left, r.bottom, addMenu()),
    layerMenu: () => popup(r.left, r.bottom, layerMenu()),
    help,
    guides: () => {
      A.guide = !A.guide;
      refresh(false, false);
    },
    grid: () => {
      A.grid = !A.grid;
      refresh(false, false);
    },
    maximize: () => {
      document.body.classList.toggle("max");
      resize();
    },
    loop: () => {
      A.loop = !A.loop;
      chromeLabels();
    },
    mute: () => {
      synth.muted = !synth.muted;
      synth.stop();
      chromeLabels();
    },
    play: toggle,
    prev: () => step(-1),
    next: () => step(1),
    snap: () => {
      A.snap = !A.snap;
      A.timeline();
    },
    precomp,
    delete: removeLayers,
    duplicate,
    rename,
    newProject: () => newProject(false),
    save,
    compSettings: () => compSettings(),
  };
  acts[name]?.();
}
function chromeLabels() {
  let c = A.c;
  $("#projectName").textContent = A.p.name;
  $("#saveState").innerHTML =
    '<b style="background:' +
    (A.dirty ? "#d0a274" : "#9cc5a8") +
    '"></b> ' +
    (A.dirty ? "已修改" : "本地工程");
  $("#compStats").textContent = c.w + " × " + c.h + "　" + c.fps + " fps";
  $("#quality").value = String(preview?.res ?? 1);
  $("#guideBtn").classList.toggle("on", A.guide);
  $("#gridBtn").classList.toggle("on", A.grid);
  $("#toolset").innerHTML = [
    ["pointer", "选择 (V)"],
    ["move", "平移"],
    ["rotate", "旋转 (R)"],
    ["scale", "缩放 (S)"],
    ["anchor", "锚点 (Y)"],
    ["pen", "贝塞尔钢笔 (G)"],
    ["pin", "变形图钉"],
  ]
    .map(
      ([a, b]) =>
        '<button class="tool ' +
        (A.tool === a ? "on" : "") +
        '" data-tool="' +
        a +
        '" title="' +
        b +
        '">' +
        ic(a) +
        "</button>",
    )
    .join("");
  $("#transport").innerHTML = [
    ["loop", "循环工作区", "loop", A.loop],
    ["prev", "上一帧", "prev"],
    ["play", A.play ? "暂停" : "播放", A.play ? "pause" : "play"],
    ["next", "下一帧", "next"],
    [
      "mute",
      synth.muted ? "开启声音" : "静音",
      synth.muted ? "mute" : "volume",
    ],
  ]
    .map(
      ([a, b, i, on]) =>
        '<button class="icon ' +
        (a === "play" ? "play-btn" : on ? "on" : "") +
        '" data-act="' +
        a +
        '" title="' +
        b +
        '">' +
        ic(i) +
        "</button>",
    )
    .join("");
  $("#emptyScene").style.display = c.layers.length ? "none" : "block";
  $("#insFootText").textContent = A.selected.length
    ? "已选择 " + A.selected.length + " 个图层"
    : "图层检查器";
  $("#status").textContent = A.exp ? "逐帧取样" : A.play ? "正在播放" : "就绪";
}
function library() {
  let c = A.c,
    source = c.layers.find((l) => l.type === "text"),
    mark = "";
  if (source) {
    let polys = outlines(c, source, 0),
      pts = polys.flat(2);
    if (pts.length) {
      let min = [Infinity, Infinity],
        max = [-Infinity, -Infinity];
      for (let p of pts)
        for (let j = 0; j < 2; j++) {
          min[j] = Math.min(min[j], p[j]);
          max[j] = Math.max(max[j], p[j]);
        }
      let [x, y] = min,
        w = max[0] - x,
        h = max[1] - y;
      mark =
        '<svg viewBox="' +
        [x - 5, -y - h - 5, w + 10, h + 10].join(" ") +
        '"><g transform="scale(1 -1)"><path fill-rule="evenodd" d="' +
        polys
          .map((poly) =>
            poly
              .map((r) => "M" + r.map((p) => p.join(" ")).join("L") + "Z")
              .join(""),
          )
          .join("") +
        '"/></g></svg>';
    }
  }
  $("#projectCard").innerHTML =
    '<div class="cardglyph">' +
    (mark || ic("comp")) +
    "</div><div><small>当前工程</small><b>" +
    esc(A.p.name) +
    "</b><span>" +
    c.duration.toFixed(1) +
    " s　/　" +
    c.fps +
    " fps</span></div>";
  let folders = [
    ["comp", "合成", A.p.comps],
    [
      "source",
      "几何源",
      c.layers.filter((l) => ["text", "shape"].includes(l.type)),
    ],
    ["audio", "音色", c.layers.filter((l) => l.type === "audio")],
  ];
  $("#resCount").textContent =
    String(folders.reduce((s, f) => s + f[2].length, 0)).padStart(2, "0") +
    " 项";
  $("#library").innerHTML = folders
    .map(
      ([k, name, items]) =>
        '<button class="tree folder" data-fold="' +
        k +
        '">' +
        ic(fold[k] ? "down" : "chevronR") +
        ic("folder") +
        name +
        "<small>" +
        String(items.length).padStart(2, "0") +
        "</small></button>" +
        (fold[k]
          ? items
              .map(
                (l) =>
                  '<button class="tree child ' +
                  (l.id === c.id || A.selected.includes(l.id) ? "active" : "") +
                  '" data-lib="' +
                  l.id +
                  '" data-kind="' +
                  k +
                  '"><span class="fileicon">' +
                  ic(l.type || "comp") +
                  "</span>" +
                  esc(l.name) +
                  "</button>",
              )
              .join("")
          : ""),
    )
    .join("");
}
function chooseTab(t) {
  A.tab = t;
  $("#timelineView").hidden = t !== "timeline";
  $("#graphView").hidden = t !== "curve";
  $("#nodeView").hidden = t !== "nodes";
  A.timeline();
  if (t === "nodes") A.nodes();
  if (t === "curve") A.curve();
  tabLabels();
}
function tabLabels() {
  $("#editTabs").innerHTML =
    [
      ["timeline", "时间轴"],
      ["curve", "曲线"],
      ["nodes", "节点"],
    ]
      .map(
        ([k, title]) =>
          '<button data-tab="' +
          k +
          '" class="' +
          (A.tab === k ? "active" : "") +
          '">' +
          ic(k) +
          title +
          "</button>",
      )
      .join("") +
    '<span class="compcrumb">' +
    esc(A.c.name) +
    "</span>";
  $("#inspectTabs")
    .querySelectorAll("button")
    .forEach((b) => b.classList.toggle("active", b.dataset.ins === A.ins));
}
function changeTool(tool) {
  A.tool = tool;
  if (!["pointer", "pen"].includes(tool)) A.guide = true;
  chromeLabels();
  A.handles();
}
function refresh(invalidate = true, render = true) {
  if (invalidate) preview?.invalidate();
  library();
  chromeLabels();
  tabLabels();
  A.inspector();
  A.timeline();
  if (A.tab === "nodes") A.nodes();
  if (A.tab === "curve") A.curve();
  if (render) resize();
  else {
    tick();
    A.handles();
  }
}
function resize() {
  if (!preview) return;
  let r = $("#well").getBoundingClientRect(),
    c = A.c;
  let s = Math.min((r.width - 16) / c.w, (r.height - 14) / c.h) * A.zoom,
    w = Math.max(8, c.w * s),
    h = Math.max(8, c.h * s);
  $("#frame").style.width = w + "px";
  $("#frame").style.height = h + "px";
  let dpr = Math.min(window.devicePixelRatio || 1, 2) * preview.res;
  preview.size(w * dpr, h * dpr);
  draw();
}
function draw() {
  if (!preview) return;
  preview.draw(A.p, A.c, A.t);
  tick();
  A.handles();
}
function tick() {
  let t = A.t,
    c = A.c,
    level = 0;
  for (let l of c.layers.filter(
    (l) => l.visible && l.type === "audio" && t >= l.start && t <= l.end,
  )) {
    let beat = Math.max(0.09, val(c, l, "beat", t)),
      v = val(c, l, "volume", t);
    level +=
      v *
      (0.37 * Math.exp(-(t % beat) * 8) +
        (l.events || []).reduce(
          (s, u) => s + (u <= t ? 1.7 * Math.exp(-(t - u) * 14) : 0),
          0,
        ));
  }
  let meter = $("#audioMeter");
  meter.innerHTML =
    '<i data-i="sound">' +
    ic(synth.muted ? "mute" : "soundwave") +
    '</i><b style="--level:' +
    Math.round(
      clamp((40 + 20 * Math.log10(Math.max(0.0001, level))) / 40) * 100,
    ) +
    '%"></b>';
  $("#cameraName span").textContent = activeCamera(c, t)?.name || "正交视图";
  $("#frameNum").textContent =
    "F " + String(Math.round(t * c.fps)).padStart(4, "0");
  let display = Boolean(c.titleCard || c.chapters?.length);
  $("#filmMeta").style.display =
    $("#chapter").style.display =
    $("#safeCorners").style.display =
      display ? "" : "none";
  if (display) {
    $("#filmMeta").textContent = c.titleCard || "";
    let i = Math.max(
        0,
        (c.chapters || []).findLastIndex((k) => t >= k.t),
      ),
      ch = c.chapters?.[i];
    $("#chapter").innerHTML = ch
      ? '<span class="number">' +
        String(i + 1).padStart(2, "0") +
        "</span><div><b>" +
        esc(ch.name) +
        "</b><small>" +
        esc(ch.en) +
        "</small></div>"
      : "";
  }
  A.timeUpdate();
  A.insUpdate();
}
function scrub(t, quant = false) {
  A.poster = false;
  if (!Number.isFinite(t)) return;
  let c = A.c;
  A.t = clamp(quant ? Math.round(t * c.fps) / c.fps : t, 0, c.duration);
  if (A.play) {
    anchorTime = A.t;
    anchorWall = performance.now();
    synth.seek(A.t);
  }
  draw();
}
function step(d) {
  stop();
  scrub((Math.round(A.t * A.c.fps) + d) / A.c.fps);
}
function stop() {
  A.play = false;
  cancelAnimationFrame(raf);
  synth.stop();
  chromeLabels();
}
async function toggle() {
  if (A.exp) return;
  if (A.play) {
    stop();
    return;
  }
  if (A.poster || A.t >= A.c.we - 0.005 || A.t < A.c.ws) A.t = A.c.ws;
  A.poster = false;
  await synth.start(A.t).catch(() => {});
  A.play = true;
  anchorTime = A.t;
  anchorWall = performance.now();
  chromeLabels();
  function loop(now) {
    if (!A.play || A.exp) return;
    let c = A.c,
      t = anchorTime + (now - anchorWall) / 1000;
    if (t >= c.we) {
      if (!A.loop) {
        A.t = c.we;
        draw();
        stop();
        return;
      }
      t = c.ws + ((t - c.ws) % (c.we - c.ws));
      anchorTime = t;
      anchorWall = now;
      synth.seek(t);
    }
    A.t = t;
    synth.tick(c, t);
    draw();
    raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);
}
function keydown(e) {
  if (
    e.target.closest("input,textarea,select,[contenteditable]") ||
    !$("#modal").hidden ||
    A.exp
  )
    return;
  let k = e.key.toLowerCase(),
    ctrl = e.ctrlKey || e.metaKey;
  if (ctrl) {
    let commands = {
      z: () => restore(e.shiftKey),
      y: () => restore(true),
      s: save,
      d: duplicate,
      c: () => (e.shiftKey ? precomp() : A.copyKeys()),
      v: () => A.pasteKeys(),
      o: () => $("#openInput").click(),
    };
    if (commands[k]) {
      e.preventDefault();
      commands[k]();
    }
    return;
  }
  let commands = {
    " ": toggle,
    arrowleft: () => step(-1),
    arrowright: () => step(1),
    f9: () => A.interpolate("bezier"),
    delete: removeLayers,
    backspace: removeLayers,
    f2: rename,
    j: () => A.jump(-1),
    k: () => A.jump(1),
    v: () => changeTool("pointer"),
    r: () => changeTool("rotate"),
    s: () => changeTool("scale"),
    y: () => changeTool("anchor"),
    g: () => changeTool("pen"),
    b: () => edit(() => (A.c.ws = Math.min(A.t, A.c.we - 0.01))),
    n: () => edit(() => (A.c.we = Math.max(A.t, A.c.ws + 0.01))),
    enter: () => A.finishPath?.(),
    escape: () => {
      closePopup();
      A.finishPath?.();
      select([]);
    },
  };
  if (commands[k]) {
    e.preventDefault();
    commands[k]();
  }
}
$("#menus").innerHTML = Object.keys(menuGroups())
  .map((k) => '<button data-menu="' + k + '">' + k + "</button>")
  .join("");
$("#createGrid").innerHTML = [
  "shape",
  "text",
  "solid",
  "particles",
  "light",
  "audio",
]
  .map((k) => '<button data-add="' + k + '">' + ic(k) + types[k] + "</button>")
  .join("");
$("#saveBtn").onclick = save;
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest("#popup, [data-menu]")) closePopup();
});
document.addEventListener("click", (e) => {
  let b = e.target.closest("button");
  if (!b) return;
  let d = b.dataset,
    r = b.getBoundingClientRect();
  if (d.menu) {
    popup(r.left, r.bottom + 3, menuGroups()[d.menu]);
    return;
  }
  if (d.act) act(d.act, { currentTarget: b });
  if (d.add) add(d.add);
  if (d.fold) {
    fold[d.fold] = !fold[d.fold];
    library();
  }
  if (d.lib) {
    if (d.kind === "comp") {
      stop();
      A.p.active = d.lib;
      A.selected = [];
      A.t = 0;
      refresh(true);
    } else select(d.lib);
  }
  if (d.ins) {
    A.ins = d.ins;
    tabLabels();
    A.inspector();
  }
  if (d.tab) chooseTab(d.tab);
  if (d.tool) changeTool(d.tool);
});
document.addEventListener("keydown", keydown);
$("#viewZoom").onchange = (e) => {
  A.zoom = +e.target.value;
  resize();
};
$("#quality").onchange = (e) => {
  preview.res = +e.target.value;
  resize();
};
preview = new Preview($("#scene"));
A.preview = preview;
inspector(A);
timeline(A);
direct(A);
refresh(true);
new ResizeObserver(() => resize()).observe($("#well"));
document.fonts.addEventListener("loadingdone", () => {
  refreshFont();
  preview.invalidate();
  draw();
});
let exportFps = 60,
  back = null;
window.videoExport = {
  runs: ["demo"],
  async begin(runId, { fps = 60 } = {}) {
    if (runId !== "demo") throw Error("未知片段");
    stop();
    if (!A.exp)
      back = {
        p: A.p,
        t: A.t,
        sel: A.selected.slice(),
        tab: A.tab,
        guide: A.guide,
        zoom: A.zoom,
        quality: preview.res,
        dirty: A.dirty,
        timeZoom: A.zoomTime,
        timeOffset: A.timeOffset,
        ins: A.ins,
        prop: A.prop,
        tool: A.tool,
      };
    A.exp = true;
    exportFps = fps;
    A.zoomTime = 1;
    A.timeOffset = 0;
    A.ins = "props";
    A.prop = "depth";
    A.tool = "pointer";
    A.p = sampleProject();
    A.t = 0;
    A.selected = [A.c.layers.find((l) => l.nodes.length).id];
    A.guide = false;
    A.zoom = 1;
    preview.res = 1;
    A.keySel.clear();
    chooseTab("timeline");
    await document.fonts.ready;
    refresh(true);
    await new Promise(requestAnimationFrame);
    return { frames: 15 * fps };
  },
  async frame(i) {
    if (!A.exp) throw Error("请先 begin");
    A.t = clamp(i / exportFps, 0, 15);
    draw();
    preview.r.getContext().finish();
    await new Promise(requestAnimationFrame);
  },
  end() {
    if (!back) return;
    let b = back;
    back = null;
    A.exp = false;
    A.p = b.p;
    A.t = b.t;
    A.selected = b.sel;
    A.guide = b.guide;
    A.zoom = b.zoom;
    A.dirty = b.dirty;
    A.zoomTime = b.timeZoom;
    A.timeOffset = b.timeOffset;
    A.ins = b.ins;
    A.prop = b.prop;
    A.tool = b.tool;
    preview.res = b.quality;
    chooseTab(b.tab);
    refresh(true);
  },
};
window.foundry = {
  get project() {
    return A.p;
  },
  get time() {
    return A.t;
  },
};
