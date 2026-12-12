"use strict";
let frameId,
  clockStart,
  audio,
  voices = [],
  fpsExport,
  oldState;
const stop = () => {
  playing = false;
  cancelAnimationFrame(frameId);
  if ($("#play")) $("#play").innerHTML = ic("play");
  silence();
};
function silence() {
  for (let v of voices)
    try {
      v.stop();
    } catch {}
  voices = [];
}
function play() {
  if (exporting) return;
  if (playing) return stop();
  if (time >= C.work[1] - 0.01 || time < C.work[0]) time = C.work[0];
  helpers = false;
  playing = true;
  shell();
  audioSync();
  clockStart = performance.now() - time * 1000;
  function playFrame() {
    if (!playing) return;
    let t = soundSource&&audio.state=="running"?Math.max(time,audio.currentTime-audioOrigin):(performance.now()-clockStart)/1000;
    if (t >= C.work[1]) {
      if (loop) {
        t = C.work[0];
        time = t;
        clockStart = performance.now() - t * 1000;
        audioSync();
      } else {
        stop();
        seek(C.work[1] - 1 / C.fps);
        return;
      }
    }
    seek(t, false);
    queueSound();
    frameId = requestAnimationFrame(playFrame);
  }
  playFrame();
}
function seek(t, quantize = true) {
  time = clamp(quantize ? Math.round(t * C.fps) / C.fps : t, 0, C.d - 0.00001);
  draw();
  syncTime();
  syncProps();
}
function step(n) {
  stop();
  seek(time + n / C.fps);
}
function jump(dir) {
  let a = entries()
    .filter(({ k }) => (k.t - time) * dir > 0.0001)
    .sort((a, b) => (a.k.t - b.k.t) * dir);
  if (a.length) seek(a[0].k.t, false);
}
function goTime() {
  ask("跳转到时间（秒）", round(time), (x) => seek(+x || 0));
}
function layout() {
  let a = $("#stage"),
    f = $("#frame"),
    w = Math.max(1, Math.min(a.clientWidth - 32, ((a.clientHeight - 30) * C.w) / C.h)) * zoom;
  Object.assign(f.style, {
    width: w + "px",
    height: (w * C.h) / C.w + "px",
    transform: "translate(" + pan[0] + "px," + pan[1] + "px)",
  });
  f.classList.toggle("alpha", alpha);
}
function maximize() {
  document.body.classList.toggle("max");
  layout();
  draw();
}
function zoomMenu(e) {
  menu(
    e,
    [0.5, 1, 1.5, 2, 3, 4].map((k) => [
      k == 1 ? "适应" : k * 100 + "%",
      () => {
        zoom = k;
        pan = [0, 0];
        layout();
        draw();
      },
    ]),
  );
}
function uiScale() {
  return +getComputedStyle(document.body).zoom || 1;
}
function splitDrag(e) {
  drag(
    e,
    (b) => {
      document.body.style.setProperty(
        "--bot",
        clamp(innerHeight - b.clientY, 160, innerHeight * 0.75) / uiScale() + "px",
      );
      layout();
      if (view == "curve") graph();
    },
    draw,
  );
}
function refresh(keep = true) {
  shell();
  project();
  inspect(keep);
  timeline();
  layout();
  draw();
}
function changeView(v) {
  view = v;
  nodeSel = [];
  let l = sel();
  if (v == "nodes" && l && ["shape", "text", "solid"].includes(l.type) && !l.nodes.length) {
    history();
    let a = node(l, "source", 36, 31),
      b = node(l, "output", Math.min(660, innerWidth * 0.54), 31);
    b.inputs.geo = a.id;
  }
  timeline();
}
function drag(e, move, end = () => {}) {
  e.preventDefault();
  e.stopPropagation();
  let f = (b) => move(b, b.clientX - e.clientX, b.clientY - e.clientY),
    g = (b) => {
      window.removeEventListener("pointermove", f);
      window.removeEventListener("pointerup", g);
      end(b);
    };
  window.addEventListener("pointermove", f);
  window.addEventListener("pointerup", g);
}
function selectLayer(id, e = {}) {
  S = e.shiftKey || e.ctrlKey ? (S.includes(id) ? S.filter((i) => i != id) : [id, ...S]) : id ? [id] : [];
  trackSel = [];
  prop = "position";
  helpers = true;
  fxTab = false;
  inspect(false);
  timeline();
  shell();
  guides();
}
function edit(k, v) {
  let l = sel();
  if (l.lock && k != "lock") {
    toast("图层已锁定");
    inspect();
    return;
  }
  history();
  if (l.type == "particle" && ["source", "collider", "emit"].includes(k)) {
    for (let z of C.layers)
      for (let n of z.nodes)
        if (
          n.type == (k == "collider" ? "collide" : "emit") &&
          n.source == l.id &&
          (k != "emit" || v == "点")
        )
          n.source = "";
  }
  if(k=="shape"&&v=="path"&&!l.paths.length){
    let id=uid(),kind=l.shape
    l.paths=[{id,closed:true}]
    let controls=t=>primitiveControls(kind,val(l,"size",t),val(l,"radius",t))
    l.p[id]=controls(time)
    for(let k of [...l.keys.size||[],...l.keys.radius||[]])key(l,id,k.t,controls(k.t),k.o)
    helpers=true
  }
  if (k == "parent") parent(l, v);
  else l[k] = v;
  if (k == "matte" && by(v)) by(v).on = false;
  if (k == "showMesh" && v) helpers = true;
  if (k == "remapped" && v && !l.keys.remap) {
    key(l, "remap", l.start, l.shift||0, "linear");
    key(l, "remap", l.end, l.end - l.start + (l.shift||0), "linear");
  }
  refresh();
}
function retime(mode){
  let l=sel(), b=comp(l.ref)
  if(!b||l.lock)return
  let u=sourceTime(l,time),span=Math.min(l.end-l.start,b.d),start=l.shift||0
  history()
  delete l.keys.remap;delete l.expr.remap
  l.remapped=mode!="normal"
  if(mode=="freeze")l.p.remap=clamp(u,0,b.d)
  if(mode=="reverse"){
    let last=clamp(start+span-1/C.fps,0,b.d-1/b.fps)
    key(l,"remap",l.start,last,"linear")
    key(l,"remap",Math.max(l.start,l.end-1/C.fps),start,"linear")
  }
  if(mode=="double"){
    key(l,"remap",l.start,start,"linear")
    key(l,"remap",l.end,start+2*(l.end-l.start),"linear")
  }
  prop="remap";expanded[l.id]=true;trackSel=[];refresh()
}
function modify(list, i, j) {
  let a = sel()[list];
  history();
  if (j == 0) a[i].on = !a[i].on;
  else if (j == 3) a.splice(i, 1);
  else a.splice(clamp(i + (j == 1 ? -1 : 1), 0, a.length - 1), 0, ...a.splice(i, 1));
  refresh();
}
function toggleLayer(id, k) {
  history();
  by(id)[k] = !by(id)[k];
  refresh();
}
function dropLayer(e, id) {
  let fx = e.dataTransfer.getData("text/fx");
  if (fx) {
    S = [id];
    return addFx(fx);
  }
  let l = by(e.dataTransfer.getData("text/layer"));
  if (!l || l.lock) return;
  history();
  let i = C.layers.indexOf(by(id));
  C.layers.splice(C.layers.indexOf(l), 1);
  C.layers.splice(i, 0, l);
  refresh();
}
function numberDrag(e, a) {
  let l = sel(),
    k = (prop = a.dataset.p),
    i = +a.dataset.i,
    v = clone(base(l, k, time)),
    x = i < 0 ? v : v[i],
    moved = false;
  if (l.lock) return;
  function update(n) {
    if (i < 0) v = n;
    else v[i] = n;
    set(l, k, v);
    syncProps();
    draw();
    if (view != "nodes") timeline();
  }
  drag(
    e,
    (b, dx) => {
      if (!moved && Math.abs(dx) < 2) return;
      if (!moved) history();
      moved = true;
      update(round(x + dx * (b.shiftKey ? 10 : b.altKey ? 0.01 : 1)));
    },
    () => {
      if (moved) return refresh();
      let input = document.createElement("input");
      input.className = "numedit mono";
      input.value = fmt(x);
      input.onpointerdown = (e) => e.stopPropagation();
      a.append(input);
      input.select();
      input.onkeydown = (e) => {
        if (e.key == "Enter") input.blur();
        if (e.key == "Escape") {
          input.value = x;
          input.blur();
        }
      };
      input.onblur = () => {
        if (isFinite(+input.value) && +input.value != x) {
          history();
          update(+input.value);
        }
        refresh();
      };
    },
  );
}
function slide(e, a) {
  let l = sel();
  if (l.lock) return;
  let r = a.getBoundingClientRect(),
    k = (prop = a.dataset.p);
  history();
  let f = (b) => {
    set(l, k, round(+a.dataset.max * clamp((b.clientX - r.left) / r.width)));
    syncProps();
    draw();
    timeline();
  };
  f(e);
  drag(e, f, () => refresh());
}
function changeColor(a) {
  if (!a.dataset.changed) {
    history();
    a.dataset.changed = 1;
  }
  set(sel(), a.dataset.p, a.value);
  syncProps();
  draw();
}
function focusProp(k) {
  prop = k;
  component = 0;
  expanded[sel().id] = true;
  timeline();
}
function makeExpr(k) {
  let l = sel();
  history();
  if (l.expr[k] != null) delete l.expr[k];
  else l.expr[k] = "value";
  prop = k;
  inspect();
  timeline();
  draw();
  let editor = $('[data-code="' + k + '"]');
  if (editor) {
    editor.scrollIntoView({ block: "nearest" });
    editor.select();
  }
}
function toggleKey(k, e) {
  if (e?.altKey) return makeExpr(k);
  let l = sel();
  if (!l || l.lock) return;
  history();
  prop = k;
  if (l.keys[k]?.length) {
    l.p[k] = base(l, k, time);
    delete l.keys[k];
  } else {
    trackSel = [key(l, k, time, l.p[k]).id];
    expanded[l.id] = true;
  }
  refresh();
}
function addKey() {
  let l = sel();
  if (l && !l.lock && prop in l.p) {
    history();
    let k = key(l, prop, time, base(l, prop, time));
    trackSel = [k.id];
    expanded[l.id] = true;
    refresh();
  }
}
function addMenu(e) {
  menu(
    e,
    Object.entries(types).map(([k, n]) => [n, () => addLayer(k), "", k]),
  );
}
function reaches(c,id,seen=new Set()){
  if(!c||seen.has(c))return false
  seen.add(c)
  return c.id==id||c.layers.some(l=>l.ref&&reaches(comp(l.ref),id,seen))
}
function addLayer(k, data = {}) {
  if (k == "comp" && !data.ref) {
    let b = P.comps.find((c) => !reaches(c,C.id));
    if (!b) return toast("请先新建另一个合成");
    data.ref = b.id;
  }
  if(k=="comp"&&reaches(comp(data.ref),C.id))return toast("合成之间不能循环嵌套")
  history();
  let l = Object.assign(layer(k), data);
  if (["shape", "solid", "text"].includes(k)) l.filled = true;
  if(k=="sound")l.start=Math.min(time,C.d-1/C.fps)
  if (k == "text") l.text = "文字";
  C.layers.unshift(l);
  S = [l.id];
  trackSel = [];
  prop = "position";
  helpers = true;
  fxTab = false;
  refresh(false);
  $("#lines")?.scrollTo(0, 0);
  return l;
}
function addField() {
  let l = sel(),
    f = addLayer("field");
  l.fields.push(f.id);
  refresh();
}
function addFx(k) {
  let l = sel();
  if (!l) return toast("先选择图层");
  history();
  if (k in ops) {
    fxTab = false;
    let id = operation(l, k);
    if (k == "morph") l.p[id + "mix"] = 0;
    if (k=="trim"&&!val(l,"line")){set(l,"line",6);l.filled=false}
  } else {
    fxTab = true;
    effect(l, k);
  }
  refresh();
  $("#ins").scrollTop = 99999;
}
function fxMenu(e) {
  menu(
    e,
    Object.entries(fxNames).map(([k, n]) => [n, () => addFx(k)]),
  );
}
function opMenu(e) {
  menu(
    e,
    Object.entries(ops).map(([k, n]) => [n, () => addFx(k)]),
  );
}
function maskMenu(e) {
  menu(e, [
    ["矩形", () => addMask("rect")],
    ["椭圆", () => addMask("ellipse")],
    ["自由路径", () => setTool("mask")],
  ]);
}
function addMask(type, pts) {
  let l = sel();
  if (!l) return;
  history();
  let id = uid();
  l.masks.push({ id, type });
  Object.assign(l.p, {
    [id + "move"]: [0, 0],
    [id + "size"]: [360, 300],
    [id + "blur"]: 0,
    [id + "path"]: pts || [],
  });
  helpers = true;
  refresh();
  $("#ins").scrollTop = 99999;
}
function convertText() {
  let l = sel(),
    ps = textPaths(l, (k) => val(l, k),true);
  history();
  helpers=true;
  l.type = "shape";
  l.shape = "path";
  l.filled = true;
  l.paths = [];
  for (let p of ps) {
    let id = uid();
    l.paths.push({ id, closed: true });
    l.p[id] = p.pts;
  }
  refresh();
}
function ask(title, v, ok) {
  dialog(title, `<input id="answer" style="width:100%" value="${esc(v)}">`, () => ok($("#answer").value));
  $("#answer").select();
}
function renameProject() {
  ask("工程名称", P.name, (x) => {
    history();
    P.name = x;
    shell();
  });
}
function renameLayer(id) {
  let l = by(id);
  ask("图层名称", l.name, (x) => {
    history();
    l.name = x;
    refresh();
  });
}
function duplicate() {
  if(!sel())return
  history();
  let dest=new Map(S.map(id=>[id,uid()])),copyId=id=>dest.get(id)||id
  for (let l of C.layers.filter((l) => S.includes(l.id))) {
    let b = clone(l);
    b.id = copyId(l.id);
    b.name += " 副本";
    for (let k of Object.values(b.keys).flat()) k.id = uid();
    for(let k of ["parent","matte","source","collider"])if(b[k])b[k]=copyId(b[k])
    for(let z of [...b.nodes,...b.ops,...b.emitters||[]])if(z.source)z.source=copyId(z.source)
    b.fields=b.fields.map(copyId)
    if(b.type=="comp")delete b.stack
    C.layers.splice(C.layers.indexOf(l), 0, b);
  }
  S = S.map(copyId);
  trackSel = [];
  refresh();
}
function remove() {
  let ids=S.filter(id=>by(id)&&!by(id).lock)
  if(!ids.length)return
  history();
  for (let l of linked(C)) if (ids.includes(l.parent)) parent(l, "");
  C.layers = C.layers.filter((l) => !ids.includes(l.id));
  trackSel = [];
  S = [];
  refresh();
}
function precompose() {
  if (!sel()) return;
  ask("预合成名称", "预合成 " + P.comps.length, (name) => {
    history();
    let c = composition(name, C.w, C.h, C.d, C.fps);
    c.blur = C.blur;
    c.angle = C.angle;
    c.phase = C.phase;
    c.layers = C.layers.filter((l) => S.includes(l.id));
    let l = layer("comp", name);
    l.ref = c.id;
    let idx = C.layers.indexOf(c.layers[0]);
    l.stack=C.layers.map(z=>z.id)
    l.collapse=true
    let links=linked(C).map(z=>z.id)
    c.links=links.filter(id=>!S.includes(id))
    C.links=[...new Set([...(C.links||[]),...S])]
    c.origin=C.id
    C.layers = C.layers.filter((b) => !S.includes(b.id));
    C.layers.splice(idx, 0, l);
    P.comps.push(c);
    S = [l.id];
    trackSel = [];
    refresh();
  });
}
function layerMenu(e, id) {
  if (id && !S.includes(id)) selectLayer(id);
  menu(e, [
    ["新建图层", addMenu],
    ["重命名", () => sel() && renameLayer(sel().id)],
    ["复制图层", duplicate, "Ctrl D"],
    ["预合成", precompose, "Ctrl Shift C"],
    ["添加效果", fxMenu],
    ["添加蒙版", maskMenu],
    ["形状操作", opMenu],
    ["删除图层", remove, "Del"],
  ]);
}
function compSettings(create = false, empty = false) {
  let c = create ? composition("合成 " + (empty ? 1 : P.comps.length + 1)) : C,
    fields = {
      name: "合成名称",
      w: "宽度",
      h: "高度",
      fps: "帧率",
      d: "时长（秒）",
      angle: "快门角度",
      phase: "快门相位",
    };
  dialog(
    create ? "新建合成" : "合成设置",
    Object.entries(fields)
      .map(([k, n]) =>
        option(n, `<input id="c_${k}" value="${esc(c[k])}" type="${k == "name" ? "text" : "number"}">`),
      )
      .join("") + option("运动模糊", '<input id="c_blur" type="checkbox" ' + (c.blur ? "checked" : "") + ">"),
    () => {
      history();
      let d = c.d;
      for (let k in fields) c[k] = k == "name" ? $("#c_name").value : +$("#c_" + k).value;
      c.w = clamp(c.w, 16, 8192);
      c.h = clamp(c.h, 16, 8192);
      c.fps = clamp(c.fps, 1, 240);
      c.d = clamp(c.d, 0.1, 3600);
      c.blur = $("#c_blur").checked;
      if (c.d != d) {
        c.work = [0, c.d];
        for (let l of c.layers) if (l.end == d) l.end = c.d;
      }
      if (empty) P = { name: "未命名工程", comps: [] };
      if (create) P.comps.push(c);
      switchComp(c.id);
    },
  );
}
function switchComp(id) {
  stop();
  cameraMode = "active";
  C = comp(id);
  time = tstart = 0;
  S = [];
  trackSel = [];
  zoom = tzoom = 1;
  pan = [0, 0];
  view = "timeline";
  prop = "position";
  invalidate();
  refresh();
}
function removeComp() {
  if (P.comps.length < 2) return toast("需要保留一个合成");
  let n=P.comps.flatMap(c=>c.layers.filter(l=>l.ref==C.id)).length
  dialog("删除当前合成？", esc(C.name)+(n?" · 同时移除 "+n+" 个引用图层":""), () => {
    history();
    P.comps = P.comps.filter((c) => c != C);
    for(let c of P.comps)c.layers=c.layers.filter(l=>l.ref!=C.id)
    switchComp(P.comps[0].id);
  });
}
function compMenu(e, id) {
  menu(e, [
    ["打开合成", () => switchComp(id)],
    [
      "添加到当前合成",
      () => {
        if (id != C.id) addLayer("comp", { ref: id, name: comp(id).name });
      },
    ],
  ]);
}
function addMarker(e) {
  ask("标记名称", "标记", (n) => {
    history();
    C.markers.push([timeX(e), n]);
    C.markers.sort((a, b) => a[0] - b[0]);
    timeline();
  });
}
function markerMenu(e, i) {
  menu(e, [
    [
      "删除标记",
      () => {
        history();
        C.markers.splice(i, 1);
        timeline();
      },
    ],
  ]);
}
function save() {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([snapshot()], { type: "application/json" }));
  a.download = P.name + ".mtv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast("工程已保存");
}
function openFile() {
  let a = document.createElement("input");
  a.type = "file";
  a.accept = ".mtv,.json";
  a.onchange = async () => {
    try {
      let data = JSON.parse(await a.files[0].text());
      if(!Array.isArray(data)||!Array.isArray(data[0]?.comps)||!Array.isArray(data[2])||
        !data[0].comps.some(c=>c.id==data[1])||!Number.isFinite(data[3]))throw Error()
      for(let c of data[0].comps){
        if(!(c.w>0&&c.h>0&&c.d>0&&c.fps>0)||!Array.isArray(c.layers)||!Array.isArray(c.work))throw Error()
        for(let l of c.layers)if(!Object.hasOwn(types,l.type)||!l.p?.position||!l.keys||!l.expr)throw Error()
      }
      let prev=snapshot()
      try{
      history();
      P = data[0];
      switchComp(data[1]);
      S = data[2];
      time = data[3];
      refresh();
      }catch(err){
        let id;[P,id,S,time]=JSON.parse(prev);C=comp(id);invalidate();refresh()
        throw err
      }
    } catch {
      toast("无法打开该工程");
    }
  };
  a.click();
}
function topMenu(e, i) {
  if (i == 3) return layerMenu(e);
  menu(
    e,
    [
      [
        ["新建工程", () => compSettings(true, true), "Ctrl N"],
        ["打开工程", openFile, "Ctrl O"],
        ["保存工程", save, "Ctrl S"],
        null,
        [
          "载入示例 · 锻字",
          () => {
            history();
            demo();
            refresh();
          },
        ],
      ],
      [
        ["撤销", () => restore(), "Ctrl Z"],
        ["重做", () => restore(false), "Ctrl Y"],
        ["复制图层", duplicate, "Ctrl D"],
        ["删除", remove, "Del"],
      ],
      [
        ["新建合成", () => compSettings(true)],
        ["合成设置", () => compSettings()],
        ["预合成", precompose],
        [
          "运动模糊",
          () => {
            history();
            C.blur = !C.blur;
            refresh();
          },
        ],
      ],
      [],
      [
        ["添加关键帧", addKey],
        ["缓入缓出", () => easeKeys("ease"), "F9"],
        ["表达式", () => sel() && makeExpr(prop)],
        ["曲线编辑器", () => changeView("curve")],
        ["节点编辑器", () => changeView("nodes")],
      ],
      [
        [
          "标准工作区",
          () => {
            document.body.classList.remove("max");
            document.body.style.removeProperty("--bot");
            changeView("timeline");
            layout();
            draw();
          },
        ],
        ["最大化画布", maximize],
        [
          "切换辅助控件",
          () => {
            helpers = !helpers;
            shell();
            guides();
          },
        ],
        ["曲线编辑器", () => changeView("curve")],
        ["节点编辑器", () => changeView("nodes")],
      ],
      [
        ["快捷键与操作", help],
        [
          "关于 Motive",
          () =>
            dialog(
              "Motive",
              "浏览器动效设计工作台 · WebGL 2<br><br>字库使用 Noto Serif SC Heavy，支持常用中文、英文与数字。",
            ),
        ],
      ],
    ][i],
  );
}
function help() {
  dialog(
    "操作指南",
    '<div style="line-height:2">空格 播放 / 暂停　← → 逐帧　J K 跳转关键帧<br>V 选择　Y 锚点　R 旋转　Q 矩形　G 钢笔<br>拖动数值调整，点击输入，Alt 拖动微调。<br>点击秒表开启动画，Alt 点击秒表编辑表达式。<br>时间轴空白处框选关键帧，Alt 拖动伸缩时间，右键编辑时间和空间插值。滚轮缩放标尺，Shift 滚动平移。<br>节点右侧输出拖至同色输入，点击输入断开。Shift 选中多个节点后可封装为组。<br>粒子发射与碰撞节点选择粒子图层作为目标。<br>Ctrl + Shift + C 预合成，项目中右键引用。<br>Ctrl + H 切换控件，Ctrl + S 保存。<br>钢笔拖动生成切线，回车结束，点击首点闭合。Alt 拖动路径点创建切线。</div>',
  );
}

window.onkeydown = (e) => {
  if ($("dialog").open) {
    if (e.key == "Enter" && e.target.tagName != "TEXTAREA") $("dialog .primary")?.click();
    return;
  }
  if (exporting || e.target.matches("input,textarea,select")) return;
  let k = e.key.toLowerCase(),
    cmd = (
      e.ctrlKey || e.metaKey
        ? {
            z: () => restore(!e.shiftKey),
            y: () => restore(false),
            s: save,
            d: duplicate,
            c: e.shiftKey ? precompose : copyKeys,
            v: pasteKeys,
            h: () => {
              helpers = !helpers;
              shell();
              guides();
            },
            n: () => compSettings(true, true),
            o: openFile,
            a: () => {
              S = C.layers.map((l) => l.id);
              refresh();
            },
          }
        : {
            " ": play,
            arrowright: () => step(1),
            arrowleft: () => step(-1),
            j: () => jump(-1),
            k: () => jump(1),
            v: () => setTool("select"),
            g: () => setTool("pen"),
            h: () => setTool("hand"),
            q: () => setTool("rect"),
            y: () => setTool("anchor"),
            t: () => setTool("text"),
            r: () => setTool("rotate"),
            enter: () => finishPath(false),
            escape: () => {
              draft = [];
              setTool("select");
            },
            delete: () => (trackSel.length ? deleteKeys() : remove()),
            f9: () => easeKeys("ease"),
            u: () => {
              if (sel()) {
                expanded[sel().id] = !expanded[sel().id];
                timeline();
              }
            },
            b: () => {
              history();
              C.work[0] = Math.min(time, C.work[1] - 0.01);
              timeline();
            },
            n: () => {
              history();
              C.work[1] = Math.max(time, C.work[0] + 0.01);
              timeline();
            },
          }
    )[k];
  if (cmd) {
    e.preventDefault();
    cmd();
  }
};
document.oncontextmenu = (e) => {
  if (!e.target.matches("input,textarea")) e.preventDefault();
};
const ready = (async () => {
  fonts = await new Response(
    (await fetch("assets/font.gz")).body.pipeThrough(new DecompressionStream("gzip")),
  ).json();
  demo();
  refresh();
  window.onresize = () => {
    layout();
    timeline();
    draw();
  };
})();
window.videoExport = {
  runs: ["demo"],
  async begin(id, { fps }) {
    await ready;
    await document.fonts.ready;
    stop();
    $("dialog").close();
    $("#menu").style.display=$("#toast").style.display="none";
    if (!exporting)
      oldState = {
        snapshot: snapshot(),
        maximized:document.body.classList.contains("max"),bottom:document.body.style.getPropertyValue("--bot"),
        scroll:["#tree","#lines","#ins"].map(q=>$(q)?.scrollTop||0),
        trackSel,expanded,tool,projectTab,muted,draft,maskMode,nodeSel,nodePan,
        cameraMode,
        zoom,
        tzoom,
        ratio,
        grid,
        alpha,
        pan,
        view,
        tstart,
        helpers,
        fxTab,
        prop,
        fold,
      };
    cameraMode = "active";
    fold = {};
    tool="select";projectTab=muted=maskMode=false;draft=[];nodeSel=[];nodePan=[0,0]
    document.body.classList.remove("max");
    document.body.style.removeProperty("--bot");
    exporting = true;
    fpsExport = fps;
    view = "timeline";
    fxTab = false;
    zoom = tzoom = ratio = 1;
    tstart = 0;
    grid = alpha = false;
    pan = [0, 0];
    demo();
    refresh(false);
    for(let id of ["#tree","#lines","#ins"])$(id)?.scrollTo(0,0)
    return { frames: 15 * fps };
  },
  async frame(i) {
    seek(i / fpsExport, false);
    output.finish();
  },
  end() {
    if (!exporting) return;
    exporting = false;
    let id;
    [P, id, S, time] = JSON.parse(oldState.snapshot);
    ({ cameraMode, zoom, tzoom, ratio, grid, alpha, pan, view, tstart, helpers, fxTab, prop, fold, trackSel,expanded,tool,projectTab,muted,draft,maskMode,nodeSel,nodePan } =
      oldState);
    C = comp(id);
    document.body.classList.toggle("max",oldState.maximized)
    document.body.style.setProperty("--bot",oldState.bottom)
    invalidate();
    refresh();
    ["#tree","#lines","#ins"].forEach((q,i)=>$(q)?.scrollTo(0,oldState.scroll[i]))
  },
};
function sourceText(a) {
  let l = sel();
  if (!l || l.lock) return;
  if (!a.dataset.changed) {
    history();
    a.dataset.changed = 1;
  }
  if (l.name.endsWith(" · " + l.text) && a.value.length < 10)
    l.name = l.name.slice(0, l.name.length - l.text.length) + a.value;
  l.text = a.value;
  invalidate();
  draw();
  timeline();
}
function exprMenu(e, k) {
  let l = sel(),
    array = Array.isArray(l.p[k]),
    other = C.layers.find((z) => z !== l);
  let samples = [
    ["时间驱动", array ? "value + time * 40" : "time * 90"],
    ["随机摆动", "wiggle(3, 24)"],
    ["循环关键帧", 'loopOut("cycle")'],
    ["往返关键帧", 'loopOut("pingpong")'],
    ["线性映射", "value * linear(time, 0, 2, 0, 1)"],
    ["平滑映射", "value * ease(time, 0, 2, 0, 1)"],
    ["延迟采样", "valueAtTime(time - 0.25)"],
  ];
  if (other)
    samples.push([
      "引用 · " + other.name,
      "thisComp.layer(" +
        JSON.stringify(other.name) +
        ").transform." +
        (array ? "position" : "rotation") +
        ".valueAtTime(time)",
    ]);
  menu(
    e,
    samples.map(([n, code]) => [
      n,
      () => {
        history();
        l.expr[k] = code;
        refresh();
      },
    ]),
  );
}
