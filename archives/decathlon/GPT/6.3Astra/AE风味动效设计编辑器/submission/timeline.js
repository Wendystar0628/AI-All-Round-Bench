let tzoom = 1,
  tstart = 0,
  speed = false,
  component = 0,
  keyClip = [],
  graphPts = [],
  nodeSel = [],
  nodePan = [0, 0];
const pct = (t) => ((t - tstart) / C.d) * tzoom * 100 + "%",
  duration = () => C.d / tzoom,
  tickUnit = () =>
    [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300].find((v) => duration() / v < 22) ||
    600,
  tc = (t) => {
    let n = Math.min(Math.ceil(C.d * C.fps) - 1, Math.floor(t * C.fps + 0.00001));
    return [
      Math.floor(n / C.fps / 3600),
      Math.floor(n / C.fps / 60) % 60,
      Math.floor(n / C.fps) % 60,
      n % C.fps,
    ]
      .map((x) => String(x).padStart(2, "0"))
      .join(":");
  },
  entries = () =>
    C.layers.flatMap((l) => Object.entries(l.keys).flatMap(([p, a]) => a.map((k) => ({ k, l, p })))),
  chosen = () => entries().filter((e) => !e.l.lock && trackSel.includes(e.k.id)),
  timeX = (e) => {
    let b = $("#ruler").getBoundingClientRect();
    return clamp(((e.clientX - b.left) / b.width) * duration() + tstart, 0, C.d);
  },
  pixelTime = (x) => (x / $("#ruler").getBoundingClientRect().width) * duration(),
  snapped = (t) => {
    if (!snap) return t;
    let d = Math.abs(pixelTime(5)),
      r = Math.round(t * C.fps) / C.fps;
    for (let n of [
      time,
      ...C.markers.map((m) => m[0]),
      ...entries()
        .filter((e) => !trackSel.includes(e.k.id))
        .map((e) => e.k.t),
    ])
      if (Math.abs(n - t) < d) {
        d = Math.abs(n - t);
        r = n;
      }
    return r;
  };
function timeline() {
  let a = $("#lower"),
    sc = $("#lines")?.scrollTop || 0,
    controls =
      btn("prev", "上一关键帧 J", "jump(-1)", "small") +
      btn("key", "添加关键帧", "addKey()", "small") +
      btn("right", "下一关键帧 K", "jump(1)", "small") +
      sep +
      btn("curve", "缓入缓出 F9", "easeKeys('ease')", "square") +
      btn("motion", "合成运动模糊", "history();C.blur=!C.blur;refresh()", "square " + (C.blur ? "on" : "")) +
      sep +
      btn("minus", "缩小", "timeZoom(.67)", "small") +
      `<input type="range" style="width:90px" min="1" max="15" step=".1" value="${tzoom}" oninput="timeZoom(+this.value/tzoom,true)">` +
      btn("plus", "放大", "timeZoom(1.5)", "small");
  a.innerHTML = `<div class="split" onpointerdown="splitDrag(event)"></div><div class="bar">${[
    ["timeline", "时间轴"],
    ["curve", "曲线编辑器"],
    ["nodes", "节点编辑器"],
  ]
    .map(([v, k]) => tab(v, k, `changeView('${v}')`, view == v))
    .join(
      "",
    )}${flex}${view == "nodes" ? '<span class="mono on" id="nodeTC">'+tc(time)+'</span><input class="nodeScrub" type="range" title="节点预览时间" value="'+time+'" min="0" max="'+C.d+'" step="'+1/C.fps+'" oninput="stop();seek(+this.value)" onpointerup="this.blur()">'+btn("plus", "添加节点", "nodeMenu(event)", "border", "添加节点") + btn("layers", "封装或展开", "bundle()", "", "节点组") + btn("fit", "复位", "nodePan=[0,0];nodes()") : controls}</div>`;
  if (view == "nodes") {
    a.innerHTML += '<div id="board"></div>';
    nodes();
    return;
  }
  let unit = tickUnit(),
    ticks = "";
  for (let i = Math.floor(tstart / unit); i * unit <= tstart + duration(); i++)
    ticks += '<div class="tick" style="left:' + pct(i * unit) + '">' + round(i * unit) + "s</div>";
  let ruler = `<div id="ruler" class="flex" onpointerdown="scrub(event)" ondblclick="addMarker(event)" onwheel="timelineWheel(event)"><div style="position:absolute;inset:35px 0 7px;background:repeating-linear-gradient(90deg,#454854 0 1px,transparent 1px ${(100 * unit) / duration() / 5}%)"></div>${ticks}${C.markers.map(([t, n], i) => `<div class="marker" style="left:${pct(t)};width:${(((C.markers[i + 1]?.[0] ?? C.d) - t) / duration()) * 100}%;--m:${["#76cabe", "#f7ae64", "#f5775b", "#8faaf2"][i % 4]}" oncontextmenu="markerMenu(event,${i})"><span class="mono" style="color:var(--m)">0${i + 1}</span>${esc(n)}</div>`).join("")}<div class="work" style="left:${pct(C.work[0])};width:${((C.work[1] - C.work[0]) / duration()) * 100}%"><i class="edge" onpointerdown="workDrag(event,0)"></i><i class="edge r" onpointerdown="workDrag(event,1)"></i></div></div>`;
  a.innerHTML += `<div class="trackHead"><div id="headL"><div class="line"><span class="timecode" onclick="goTime()">${tc(time)}</span>${flex}<span class="mono mut">${C.fps} fps</span></div><div class="line mut tiny">${view == "timeline" ? ic("eye") + "&nbsp; " + ic("lock") + "　 #　　 图层名称" + flex + "模式　　　 父级　" : graphOptions()}</div></div>${ruler}</div><div id="needle"></div>`;
  if (view == "timeline") {
    let html = "";
    for (let [i, l] of C.layers.entries()) {
      let open = expanded[l.id],
        a = Object.entries(l.keys).filter(([p, k]) => k.length),
        all = a.flatMap(([p, ks]) => ks),
        width = ((l.end - l.start) / duration()) * 100;
      let small = (icon, title, cmd, cl = "") =>
          btn(icon, title, "event.stopPropagation();" + cmd, "small " + cl),
        name = `<div class="trackName ${S.includes(l.id) ? "selected" : ""}" data-l="${l.id}" onclick="selectLayer('${l.id}',event)" oncontextmenu="layerMenu(event,'${l.id}')" draggable="true" ondragstart="event.dataTransfer.setData('text/layer','${l.id}')" ondragover="event.preventDefault()" ondrop="dropLayer(event,'${l.id}')">
${small("eye", "显示", `toggleLayer('${l.id}','on')`, l.on ? "" : "dim")}${small(l.lock ? "lock" : "unlock", "锁定", `toggleLayer('${l.id}','lock')`, l.lock ? "on" : "dim")}<span class="no">${i + 1}</span><span class="lc" style="background:${colors[l.type]}"></span>${small(open ? "down" : "right", "显示关键帧", `expanded['${l.id}']=!expanded['${l.id}'];timeline()`, "mut")}${ic(l.type, "color:" + colors[l.type])}<span class="flex label" ondblclick="renameLayer('${l.id}')">${esc(l.name)}</span>${small("motion", "运动模糊", `toggleLayer('${l.id}','motion')`, l.motion ? "on" : "dim wide")}${drop(blends, l.blend, `history();by('${l.id}').blend=this.value;refresh()`, "")}${drop(layerList(l), l.parent, `history();parent(by('${l.id}'),this.value);refresh()`, "")}</div>`;
      let clip = `<div class="clip" onpointerdown="clipDrag(event,'${l.id}')" style="--color:${colors[l.type]};left:${pct(l.start)};width:${width}%;opacity:${l.on ? 1 : 0.27}"><i class="edge"></i><i class="edge r"></i>${l.type == "sound" ? wave(l) : ""}</div>`;
      html +=
        '<div class="track">' +
        name +
        '<div class="lane">' +
        clip +
        diamonds(all,true) +
        "</div></div>";
      if (open && !a.length)
        html +=
          '<div class="track"><div class="trackName sub mut">点击属性秒表，开始设置关键帧</div><div class="lane"></div></div>';
      if (open)
        for (let [p, keys] of a)
          html += `<div class="track"><div class="trackName sub" onclick="S=['${l.id}'];focusProp('${p}')">${small("watch", "关闭动画", `S=['${l.id}'];toggleKey('${p}')`, "on")}　${pname(p)}${flex}<span class="mono on" data-v="${l.id}:${p}">${displayVal(val(l, p))}</span></div><div class="lane">${diamonds(keys)}</div></div>`;
    }
    a.innerHTML +=
      '<div id="lines" onpointerdown="marquee(event)" oncontextmenu="keyMenu(event)" style="--tick:' +
      (unit / duration()) * 100 +
      '%">' +
      html +
      "</div>";
    $("#lines").scrollTop = sc;
    $$(".trackName select").forEach((z) => (z.onclick = (e) => e.stopPropagation()));
  } else {
    a.innerHTML +=
      '<div id="graph"><canvas onpointerdown="graphDrag(event)" oncontextmenu="keyMenu(event)"></canvas></div>';
    graph();
  }
  syncTime();
}
function wave(l) {
  let s = "";
  const span=(l.end-l.start)/400
  for(let i=0;i<400;i++){
    let peak=0
    for(let j=0;j<16;j++)peak=Math.max(peak,Math.abs(synth(l,l.start+(i+j/16)*span)))
    let r=clamp(Math.sqrt(peak)*1.65,.025,1)*9
    s+="M" + i + " " + (10 - r) + "v" + r * 2;
  }
  return (
    '<svg style="width:100%;height:100%;color:#90edbd" viewBox="0 0 400 20" preserveAspectRatio="none"><path stroke-width=".65" d="' +
    s +
    '"/></svg>'
  );
}
function displayVal(v) {
  return Array.isArray(v) ? (Array.isArray(v[0]) ? "路径" : v.map(fmt).join(", ")) : fmt(v);
}
function diamonds(ks,aggregate=false) {
  const groups=new Map()
  for(const k of ks){let id=aggregate?k.t:k.id;if(!groups.has(id))groups.set(id,[]);groups.get(id).push(k)}
  return [...groups.values()].map(group=>{
    let k=group[0], ids=group.map(z=>z.id),stack=group.length>1
    return `<b class="diamond ${ids.some(id=>trackSel.includes(id))?'kSel':''} ${k.o} ${stack?'stacked':''}" data-key="${k.id}" data-keys="${ids.join(',')}" style="left:${pct(k.t)}" title="${tc(k.t)}${stack?' · '+group.length+' 个关键帧':''}" onpointerdown="keyDrag(event,'${k.id}')"></b>`
  }).join('')
}
function syncTime() {
  level();
  if(view=="nodes"){syncNodes();return}
  $(".timecode").textContent = tc(time);
  let r = $("#ruler"),
    x = r.offsetLeft + (r.offsetWidth * (time - tstart)) / duration();
  $("#needle").style.left = x + "px";
  $("#needle").hidden = x < r.offsetLeft;
  $$("[data-v]").forEach((a) => {
    let [id, p] = a.dataset.v.split(":");
    a.textContent = displayVal(val(by(id), p));
  });
  if (view == "curve") graph();
}
function timeZoom(q, light = false) {
  let n = clamp(tzoom * q, 1, 90),
    u = (time - tstart) / duration();
  tzoom = n;
  tstart = clamp(time - u * duration(), 0, C.d - duration());
  if (!light) timeline();
  else
    document.onpointerup = () => {
      document.onpointerup = null;
      timeline();
    };
}
function timelineWheel(e) {
  if (e.shiftKey) {
    tstart = clamp(tstart + Math.sign(e.deltaY) * duration() * 0.1, 0, C.d - duration());
    timeline();
  } else timeZoom(e.deltaY > 0 ? 0.8 : 1.25);
}
function scrub(e) {
  if (e.button) return;
  stop();
  let f = (e) => seek(timeX(e));
  f(e);
  drag(e, f);
}
function workDrag(e, i) {
  history();
  drag(e, (b) => {
    C.work[i] = clamp(timeX(b), i ? C.work[0] + 1 / C.fps : 0, i ? C.d : C.work[1] - 1 / C.fps);
    timeline();
  });
}
function clipDrag(e, id) {
  let l = by(id);
  if (l.lock || e.button) return;
  if (e.shiftKey) return marquee(e);
  let edge = e.target.classList.contains("edge"),
    right = e.target.classList.contains("r"),
    a = l.start,
    shift=l.shift||0,
    b = l.end,
    ks = Object.values(l.keys)
      .flat()
      .map((k) => [k, k.t]);
  history();
  S = [id];
  trackSel = [];
  drag(
    e,
    (_, dx) => {
      let d = snapped((right ? b : a) + pixelTime(dx)) - (right ? b : a);
      if (edge) {
        if (right) l.end = clamp(b + d, a + 0.01, C.d);
        else {l.start=clamp(a+d,0,b-.01);if(["comp","sound"].includes(l.type))l.shift=shift+l.start-a}
      } else {
        d = clamp(d, -a, C.d - b);
        l.start = a + d;
        l.end = b + d;
        ks.forEach(([k, t]) => (k.t = t + d));
      }
      invalidate();
      timeline();
      draw();
    },
    () => refresh(),
  );
}
function marquee(e) {
  if (!e.target.matches(".lane,#lines,.clip") || e.button) return;
  let a = document.createElement("div");
  a.className = "marquee";
  document.body.append(a);
  let old = e.shiftKey ? trackSel : [];
  drag(
    e,
    (b, dx, dy) => {
      Object.assign(a.style, {
        left: Math.min(b.clientX, e.clientX) / uiScale() + "px",
        top: Math.min(b.clientY, e.clientY) / uiScale() + "px",
        width: Math.abs(dx) / uiScale() + "px",
        height: Math.abs(dy) / uiScale() + "px",
      });
    },
    () => {
      let r = a.getBoundingClientRect();
      trackSel = [
        ...old,
        ...$$(".diamond")
          .filter((z) => {
            let b = z.getBoundingClientRect();
            return b.x < r.right && b.right > r.x && b.y < r.bottom && b.bottom > r.y;
          })
          .flatMap((b) => b.dataset.keys.split(",")),
      ];
      trackSel=[...new Set(trackSel)];a.remove();timeline();
    },
  );
}
function keyDrag(e, id) {
  let { k, l, p } = entries().find((a) => a.k.id == id);
  if (l.lock) return;
  S = [l.id];
  prop = p;
  let ids=e.target.dataset.keys?.split(",")||[id];
  if(!ids.every(i=>trackSel.includes(i)))trackSel=e.shiftKey?[...new Set([...trackSel,...ids])]:ids;
  else if(e.shiftKey)trackSel=trackSel.filter(i=>!ids.includes(i));
  inspect()
  if(!trackSel.length){timeline();return}
  if (e.button) {
    $$(".diamond").forEach((d) => d.classList.toggle("kSel",d.dataset.keys.split(",").some(i=>trackSel.includes(i))));
    return;
  }
  let a = chosen().filter(z=>view!="curve"||(z.l===l&&z.p==p)).map((z) => ({ ...z, t: z.k.t, v: z.k.v })),
    lo = Math.min(...a.map((z) => z.t)),
    hi = Math.max(...a.map((z) => z.t)),
    origin = k.t,
    anchor = origin == lo ? hi : lo,
    scale = graphPts.scale;
  history();
  drag(
    e,
    (b, dx, dy) => {
      let d = Math.abs(dx)<1?0:snapped(origin+pixelTime(dx))-origin;dy/=uiScale();
      if(!e.altKey)d=clamp(d,-lo,C.d-hi);
      for (let z of a) {
        z.k.t = clamp(
            e.altKey && origin != anchor
              ? anchor + (z.t - anchor) * Math.max(0.01, 1 + d / (origin - anchor))
              : z.t + d,
            0,
            C.d);
        if (view == "curve" && speed && scale && Math.abs(dy) > 0.5) {
          let a = z.l.keys[z.p],
            i = a.indexOf(z.k);
          for (let [side, n] of [
            ["in", i - 1],
            ["out", i + 1],
          ]) {
            let near = a[n];
            if (!near) continue;
            let speedAvg=intervalDistance(z.k,near,z.p,component)/Math.max(.0001,Math.abs(near.t-z.t));
            let target = Math.max(0, (z.initial ??= graphPts.at(z.t)) - dy / scale),
              slope = target / Math.max(0.0001, speedAvg),
              x = Math.min(0.38, 0.95 / (slope || 0.01));
            z.k[side] = side == "in" ? [1 - x, 1 - x * slope] : [x, x * slope];
            z.k[side == "in" ? "i" : "o"] = "ease";
          }
        }
        if (
          view == "curve" &&
          !speed &&
          scale &&
          Math.abs(dy) > 0.5 &&
          typeof z.v != "string" &&
          !Array.isArray(z.v?.[0])
        ) {
          let x = clone(z.v);
          if (Array.isArray(x)) x[component] -= dy / scale;
          else x -= dy / scale;
          z.k.v = x;
        }
        z.l.keys[z.p].sort((a, b) => a.t - b.t);
      }
      invalidate();
      draw();
      timeline();
      syncProps();
    },
    () => refresh(),
  );
}
function keyMenu(e) {
  menu(e, [
    ["跳到此帧", () => chosen().length && seek(chosen()[0].k.t, false)],
    ["缓入缓出", () => easeKeys("ease"), "F9"],
    ...["进入", "离开"].flatMap((s, i) =>
      ["linear", "ease", "hold"].map((v, j) => [
        s + " · " + ["线性", "贝塞尔", "定格"][j],
        () => easeKeys(v, i ? "o" : "i"),
      ]),
    ),
    null,
    ["空间 · 直线", () => spatial(0)],
    ["空间 · 曲线", () => spatial(1)],
    ["空间 · 尖角", () => spatial(2)],
    null,
    ["复制关键帧", copyKeys, "Ctrl C"],
    ["粘贴", pasteKeys, "Ctrl V"],
    ["删除", deleteKeys, "Del"],
  ]);
}
function easeKeys(v, side) {
  history();
  for (let { k } of chosen()) {
    if (side) k[side] = v;
    else {
      k.i = k.o = v;
      delete k.in;
      delete k.out;
    }
  }
  refresh();
}
function spatial(type) {
  history();
  for (let { k, p, l } of chosen())
    if (p == "position") {
      let a = l.keys[p],
        i = a.indexOf(k),
        u = a[i - 1]?.v || k.v,
        v = a[i + 1]?.v || k.v;
      if (!type) {
        delete k.left;
        delete k.right;
      } else {
        k.left = mul(minus(u, type == 2 ? k.v : v), 0.28);
        k.right = mul(minus(v, type == 2 ? k.v : u), 0.28);
      }
    }
  helpers = true;
  refresh();
}
function copyKeys() {
  keyClip = chosen().map(({ l, p, k }) => ({ id: l.id, p, k: clone(k) }));
  toast("已复制 " + keyClip.length + " 个关键帧");
}
function pasteKeys() {
  history();
  let a = Math.min(...keyClip.map((z) => z.k.t)),
    one = new Set(keyClip.map((z) => z.id)).size == 1;
  trackSel = [];
  for (let { id, p, k } of keyClip) {
    let l = one && sel() ? sel() : by(id);
    if (!l || !(p in l.p)) continue;
    let r = key(l, p, clamp(time + k.t - a, 0, C.d), k.v);
    Object.assign(r, clone(k), { id: r.id, t: r.t });
    trackSel.push(r.id);
  }
  refresh();
}
function deleteKeys() {
  history();
  for (let { k, l, p } of chosen()) {
    l.p[p] = base(l, p, time);
    l.keys[p] = l.keys[p].filter((a) => a != k);
  }
  trackSel = [];
  refresh();
}
function graphOptions() {
  let l = sel();
  if (!l) return "请先选择图层";
  return (
    drop(
      Object.fromEntries(
        [
          ...new Set([
            prop,
            ...Object.keys(l.keys),
            ...Object.keys(l.expr),
            "position",
            "scale",
            "rotation",
            "opacity",
          ]),
        ].map((k) => [k, pname(k)]),
      ),
      prop,
      "prop=this.value;component=0;timeline()",
    ) +
    drop({ 0: "X", 1: "Y", 2: "Z" }, component, "component=+this.value;graph()", "") +
    drop({ 0: "值曲线", 1: "速度曲线" }, +speed, "speed=!!+this.value;graph()", "")
  );
}
function graph() {
  let l = sel(),
    cv = $("#graph canvas");
  if (!cv || !l) return;
  let w = (cv.width = cv.offsetWidth),
    h = (cv.height = cv.offsetHeight),
    x = ctx(cv),
    get = (t) => val(l, prop, t),
    value = (v) => +(Array.isArray(v) ? v[component] : v) || 0,
    at = (t) => {
      if (!speed) return value(get(t));
      return propertySpeed(l,prop,t,component);
    },
    a = l.keys[prop] || [],
    left = $("#headL").offsetWidth,
    width = w - left,
    samples = Array.from({ length: Math.max(2, width) }, (_, i) => at(tstart + (i / width) * duration())),
    min = speed?0:Math.min(...samples),
    max = Math.max(...samples),
    scale = (h - 51) / Math.max(max - min, 1),
    Y = (y) => h - 26 - (y - min) * scale,
    X = (t) => left + ((t - tstart) / duration()) * width;
  graphPts = [];
  graphPts.scale = scale;
  graphPts.at = at;
  x.fillStyle = "#222329";
  x.fillRect(0, 0, left, h);
  x.fillStyle = "#dcdee6";
  x.font = "13px sans-serif";
  x.fillText(l.name + "  /  " + pname(prop), 16, 29);
  x.fillStyle = "#ff994e";
  x.fillText(fmt(at(time)) + (speed ? " / 秒" : ""), 16, 53);
  x.fillStyle = "#9ca1b0";
  x.fillText("右键设置插值 · 拖动手柄调整缓动", 16, 85);
  for (let i = 0; i <= 4; i++) {
    let n = min + (i / 4) * (max - min || 1);
    x.fillText(fmt(n), left - 64, Y(n) + 3);
    x.fillStyle = "#383941";
    x.fillRect(left, Y(n), width, 1);
    x.fillStyle = "#9ca1b0";
  }
  x.strokeStyle = "#ffa354";
  x.lineWidth = 2;
  x.beginPath();
  samples.forEach((v, i) => x.lineTo(left + i, Y(v)));
  x.stroke();
  for (let [i, k] of a.entries()) {
    let u = X(k.t),
      v = Y(at(k.t));
    if (u < left - 4 || u > w + 4) continue;
    if (trackSel.includes(k.id))
      for (let side of ["in", "out"]) {
        let b = side == "in" ? a[i - 1] : a[i + 1];
        if (!b) continue;
        let linear=k[side=='in'?'i':'o']=='linear', dt = X(b.t) - u,
          dv = Y(value(b.v)) - Y(value(k.v)) || -65,
          d = linear?(side=="in"?[2/3,2/3]:[1/3,1/3]):k[side] || (side == "in" ? [0.6, 1] : [0.4, 0]),
          r = u + dt * (side == "in" ? 1 - d[0] : d[0]),
          s = speed ? Y(propertySpeed(l,prop,k.t,component,side=="in"?-1:1)):v + dv * (side == "in" ? 1 - d[1] : d[1]);
        x.beginPath();
        x.moveTo(u, v);
        x.lineTo(r, s);
        x.strokeStyle = "#b7bcce";
        x.lineWidth = 1;
        x.stroke();
        x.fillStyle = "#fafaff";
        x.beginPath();
        x.arc(r, s, 4, 0, 7);
        x.fill();
        graphPts.push({u:r,v:s,k,side,dt,dv,d,avg:intervalDistance(b,k,prop,component)/Math.max(.00001,Math.abs(b.t-k.t)),velocity:(h-26-s)/scale});
      }
    x.fillStyle = trackSel.includes(k.id) ? "#ff994e" : "#fff";
    x.fillRect(u - 4, v - 4, 8, 8);
    graphPts.push({ u, v, k });
  }
}
function graphDrag(e) {
  let z = graphPts.find((a) => Math.hypot(a.u - e.offsetX, a.v - e.offsetY) < 9);
  if (!z) {
    scrub(e);
    return;
  }
  if (!z.side) {
    if (e.button) {
      trackSel = [z.k.id];
      graph();
      return;
    }
    return keyDrag(e, z.k.id);
  }
  history();
  let sign = z.side == "in" ? -1 : 1;
  drag(
    e,
    (_, dx, dy) => {
      z.k[sign == 1 ? "o" : "i"] = "ease";
      let nx=clamp(z.d[0]+sign*dx/uiScale()/z.dt,.001,.999),ny=z.d[1]+sign*dy/uiScale()/z.dv;
      if(speed){let m=Math.max(0,z.velocity-dy/uiScale()/graphPts.scale)/Math.max(.0001,z.avg);ny=sign>0?nx*m:1-(1-nx)*m}
      z.k[z.side]=[nx,ny];
      invalidate();
      graph();
      draw();syncProps();
    },
    refresh,
  );
}

const nodeTypes = {
    source: "输入几何",
    rect: "生成矩形",
    ellipse: "生成椭圆",
    union: "布尔并集",
    diff: "布尔差集",
    intersect: "布尔交集",
    morph: "轮廓形变",
    trim: "修剪轮廓",
    output: "输出几何",
    emit: "粒子发射",
    collide: "粒子碰撞",
    transform: "变换",
    repeat: "分布实例",
    merge: "合并轮廓",
    deform: "场变形",
    number: "标量",
    color: "颜色",
    vector: "向量",
    field: "空间场",
  },
  portColors = { geo: "#73d3ac", number: "#b79bfa", vector: "#70aff8", field: "#f28f65", color: "#f2cd68" },
  ports = {
    source: [],
    rect: ["size", "radius"],
    ellipse: ["size"],
    union: ["geo", "other"],
    diff: ["geo", "other"],
    intersect: ["geo", "other"],
    trim: ["geo", "from", "to", "offset"],
    morph: ["geo", "other", "mix"],
    emit: ["geo"],
    collide: ["geo"],
    output: ["geo", "color"],
    transform: ["geo", "move", "turn", "factor"],
    repeat: ["geo", "count", "move", "turn", "factor"],
    merge: ["geo", "other"],
    deform: ["geo", "field"],
    number: [],
    vector: [],
    field: [],
    color: [],
  },
  outType = (n) => (portColors[n.type] ? n.type : "geo"),
  inType = (k) =>
    ({ geo: "geo", other: "geo", size: "vector", field: "field", color: "color", move: "vector" })[k] ||
    "number";
function nodeMenu(e) {
  if (!sel()) return toast("请先选择几何图层");
  menu(
    e,
    Object.entries(nodeTypes).map(([k, v]) => [
      v,
      () => {
        history();
        let l = sel(),
          x = 40,
          y = 30;
        while (
          l.nodes.some((n) => Math.abs(n.x + nodePan[0] - x) < 183 && Math.abs(n.y + nodePan[1] - y) < 180)
        ) {
          x += 219;
          if (x > $("#board").offsetWidth - 175) {
            x = 40;
            y += 195;
          }
        }
        node(l, k, x - nodePan[0], y - nodePan[1]);
        refresh();
      },
    ]),
  );
}
function nodes() {
  let b = $("#board"),
    l = sel();
  if (!b) return;
  if (!l || !["text", "shape", "solid"].includes(l.type)) {
    b.innerHTML = '<div class="pad">选择形状、文字或三维几何进行编辑</div>';
    return;
  }
  let memo=geometry(l,time,new Set(),"*").memo,html="<svg></svg>";
  for (let id of new Set(l.nodes.map((n) => n.group).filter(Boolean))) {
    let arr = l.nodes.filter((n) => n.group == id),
      xs = arr.map((n) => n.x),
      ys = arr.map((n) => n.y),
      left = Math.min(...xs) - 14,
      top = Math.min(...ys) - 31;
    if (arr[0].compact) {
      let ids = arr.map((n) => n.id),
        portsHtml = "",
        y = 0;
      for (let n of arr) {
        let ins = ports[n.type].filter((k) => !ids.includes(n.inputs[k])),
          show =
            l.nodes.some((z) => !ids.includes(z.id) && Object.values(z.inputs).includes(n.id)) ||
            !arr.some((z) => Object.values(z.inputs).includes(n.id));
        let slots = ins
          .map(
            (k) =>
              '<div class="port"><i data-input="' +
              k +
              '" style="--port:' +
              portColors[inType(k)] +
              '" onpointerdown="unwire(event,&quot;' +
              n.id +
              "&quot;,&quot;" +
              k +
              '&quot;)"></i>' +
              nodeTypes[n.type] +
              " · " +
              (names[k] || { geo: "几何", other: "几何 B", field: "空间场" }[k]) +
              "</div>",
          )
          .join("");
        if (show)
          slots +=
            '<div class="port">' +
            flex +
            nodeTypes[n.type] +
            ' · 输出<i class="out" style="--port:' +
            portColors[outType(n)] +
            '" onpointerdown="wire(event,&quot;' +
            n.id +
            '&quot;)"></i></div>';
        portsHtml += '<div data-node="' + n.id + '">' + slots + "</div>";
      }
      html +=
        '<div class="node" style="border-color:#9a71d4;left:' +
        (left + nodePan[0]) +
        "px;top:" +
        (top + nodePan[1]) +
        'px"><h4 onpointerdown="moveNode(event,&quot;' +
        arr[0].id +
        '&quot;)">' +
        ic("layers") +
        "节点组 · " +
        arr.length +
        flex +
        '<button class="small" title="展开节点组" onpointerdown="event.stopPropagation()" onclick="compactGroup(&quot;' +
        id +
        '&quot;)">' +
        ic("down") +
        "</button></h4>" +
        portsHtml +
        "</div>";
      continue;
    }
    html +=
      '<div class="groupFrame" style="left:' +
      (left + nodePan[0]) +
      "px;top:" +
      (top + nodePan[1]) +
      "px;width:" +
      (Math.max(...xs) - left + 177) +
      "px;height:" +
      (Math.max(...ys) - top + 206) +
      'px" onpointerdown="moveNode(event,\'' +
      arr[0].id +
      "')\">节点组　" +
      arr.length +
      ' 个节点　<button class="small" style="display:inline-flex;vertical-align:middle" title="折叠节点组" onpointerdown="event.stopPropagation()" onclick="compactGroup(&quot;' +
      id +
      '&quot;)">' +
      ic("layers") +
      "</button></div>";
  }
  for (let n of l.nodes) {
    if (n.compact && n.group) continue;
    let id = n.id,
      type = outType(n),
      m = memo[id],
      extra =
        n.type == "emit" || n.type == "collide"
          ? drop(
              { ...layerList(l, (z) => z.type == "particle"), "": "选择粒子系统" },
              n.source,
              `history();sel().nodes.find(n=>n.id=='${id}').source=this.value;refresh()`,
            )
          : n.type == "source" || n.type == "field"
            ? drop(
                {
                  ...layerList(l, (z) =>
                    n.type == "field" ? z.type == "field" : ["shape", "text", "solid"].includes(z.type),
                  ),
                  "": n.type == "field" ? "选择空间场" : "当前图层",
                },
                n.source,
                `history();sel().nodes.find(n=>n.id=='${id}').source=this.value;refresh()`,
              )
            : ["number", "color", "vector"].includes(n.type)
              ? group(l, id + (n.type == "vector" ? "move" : n.type))
              : "";
    html += `<div class="node" data-node="${id}" style="left:${n.x + nodePan[0]}px;top:${n.y + nodePan[1]}px;border-color:${nodeSel.includes(id) ? "#ff994e" : n.group ? "#9c86e7" : "#454853"}"><h4 onpointerdown="moveNode(event,'${id}')" oncontextmenu="nodeContext(event,'${id}')">${ic(n.group ? "layers" : "nodes")}${nodeTypes[n.type]}${flex}<span class="mono mut">${type == "geo" && m ? m.length + " 路径" : ""}</span></h4>${type=="geo"?'<canvas class="nodePreview" width="314" height="96"></canvas>':''}<div class="port">${flex}${{ geo: "几何", number: "标量", vector: "向量", field: "场", color: "颜色" }[type]}<i class="out" style="--port:${portColors[type]}" onpointerdown="wire(event,'${id}')"></i></div>${extra}
${ports[n.type].map((k) => `<div class="port"><i data-input="${k}" style="--port:${portColors[inType(k)]}" onpointerdown="unwire(event,'${id}','${k}')"></i>${["geo", "other", "field", "color"].includes(k) ? { geo: "输入几何", other: "几何 B", field: "空间场", color: "颜色" }[k] : n.inputs[k]?'<span class="mut">'+pname(k)+'</span>'+flex+'<span class="mono driven"></span>': group(l, id + k)}</div>`).join("")}</div>`;
  }
  b.innerHTML = html;
  b.oncontextmenu = (e) => {
    if (!e.target.closest(".node")) nodeMenu(e);
  };
  b.onpointerdown = (e) => {
    if (e.target != b || e.button) return;
    let start = nodePan;
    nodeSel = [];
    drag(
      e,
      (e, x, y) => {
        nodePan = plus(start, mul([x, y], 1 / uiScale()));
        nodes();
      },
      nodes,
    );
  };
  syncNodes(memo);
  wires();
}
function syncNodes(memo) {
  if($("#nodeTC"))$("#nodeTC").textContent=tc(time)
  if($(".nodeScrub"))$(".nodeScrub").value=time
  const l=sel()
  if(!l?.nodes.length)return
  memo??=geometry(l,time,new Set(),"*").memo
  for(let n of l.nodes){
    const el=$('[data-node="'+n.id+'"]'),data=memo[n.id]
    if(!el)continue
    for(let slot of el.querySelectorAll("[data-input]")){
      let k=slot.dataset.input,src=n.inputs[k],srcNode=l.nodes.find(z=>z.id==src),v=slot.parentNode.querySelector(".driven")
      slot.title=srcNode?"已连接 "+nodeTypes[srcNode.type]+" · 单击断开":"输入 · "+(names[k]||k)
      if(v)v.textContent=displayVal(memo[src])
    }
    let a=el.querySelector("canvas")
    if(!a||!Array.isArray(data))continue
    el.querySelector("h4 span.mono").textContent=data.length+" 路径"
    let x=ctx(a);x.resetTransform();x.clearRect(0,0,a.width,a.height)
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity,count=0
    for(let path of data)for(let [u,v] of path.pts){left=Math.min(left,u);right=Math.max(right,u);top=Math.min(top,v);bottom=Math.max(bottom,v);count++}
    a.title=count+" 个顶点"+(count?" · "+fmt(right-left)+" × "+fmt(bottom-top):"")
    if(!count)continue
    let k=Math.min(284/Math.max(.01,right-left),78/Math.max(.01,bottom-top))
    x.translate(157,48);x.scale(k,k);x.translate(-(right+left)/2,-(bottom+top)/2)
    x.lineWidth=1.7/k;x.fillStyle="#82d4bd66";x.strokeStyle="#8ad7c3"
    x.fill(path2(data.filter(p=>p.closed)),"nonzero");x.stroke(path2(data))
  }
}
function wires(extra = "") {
  let b = $("#board"),
    r = b.getBoundingClientRect(),
    path = "";
  for (let n of sel().nodes)
    for (let [k, id] of Object.entries(n.inputs)) {
      let a = $('[data-node="' + id + '"] .out'),
        z = $('[data-node="' + n.id + '"] [data-input="' + k + '"]');
      if (!a || !z) continue;
      let p = a.getBoundingClientRect(),
        q = z.getBoundingClientRect();
      path += wirePath(p.x - r.x + 5, p.y - r.y + 5, q.x - r.x + 5, q.y - r.y + 5, portColors[inType(k)]);
    }
  $("#board>svg").innerHTML = path + extra;
}
function wirePath(x, y, u, v, col) {
  [x, y, u, v] = mul([x, y, u, v], 1 / uiScale());
  return (
    '<path stroke="' +
    col +
    '" stroke-width="2" d="M' +
    x +
    " " +
    y +
    " C" +
    (x + 80) +
    " " +
    y +
    " " +
    (u - 80) +
    " " +
    v +
    " " +
    u +
    " " +
    v +
    '"/>'
  );
}
function wire(e, id) {
  let l = sel(),
    type = outType(l.nodes.find((n) => n.id == id)),
    r = $("#board").getBoundingClientRect();
  drag(
    e,
    (b) =>
      wires(wirePath(e.clientX - r.x, e.clientY - r.y, b.clientX - r.x, b.clientY - r.y, portColors[type])),
    (b) => {
      let d = document.elementFromPoint(b.clientX, b.clientY),
        k = d?.dataset.input,
        to = d?.closest("[data-node]")?.dataset.node;
      if (k && to != id) {
        let reaches = (a, id, seen = new Set()) => {
          if (a == id) return true;
          if (seen.has(a)) return false;
          seen.add(a);
          let n = l.nodes.find((n) => n.id == a);
          return n && Object.values(n.inputs).some((z) => reaches(z, id, seen));
        };
        if (reaches(id, to)) {
          toast("连接会形成节点循环");
          return wires();
        }
        if (inType(k) == type) {
          history();
          l.nodes.find((n) => n.id == to).inputs[k] = id;
        } else toast("端口类型不匹配");
      }
      refresh();
    },
  );
}
function unwire(e, id, k) {
  history();
  delete sel().nodes.find((n) => n.id == id).inputs[k];
  refresh();
}
function moveNode(e, id) {
  let l = sel(),
    n = l.nodes.find((a) => a.id == id);
  if (!nodeSel.includes(id))
    nodeSel = [
      ...(e.shiftKey ? nodeSel : []),
      ...l.nodes.filter((a) => a == n || (n.group && a.group == n.group)).map((a) => a.id),
    ];
  let arr = l.nodes.filter((n) => nodeSel.includes(n.id)).map((n) => [n, n.x, n.y]);
  history();
  drag(
    e,
    (_, x, y) => {
      for (let [a, u, v] of arr) {
        a.x = u + x / uiScale();
        a.y = v + y / uiScale();
      }
      nodes();
    },
    nodes,
  );
}
function bundle() {
  if (!sel()) return;
  history();
  let id = uid(),
    arr = sel().nodes.filter((n) => nodeSel.includes(n.id));
  if (!arr.length) return toast("Shift 单击选中多个节点");
  let remove = arr.every((n) => n.group);
  for (let a of arr) {
    a.group = remove ? "" : id;
    a.compact = !remove;
  }
  nodes();
}
function nodeContext(e, id) {
  menu(e, [
    ["复制所选分支", copyBranch],
    [
      "复制节点",
      () => {
        history();
        let l = sel(),
          n = l.nodes.find((n) => n.id == id),
          z = node(l, n.type, n.x + 20, n.y + 28);
        z.inputs = clone(n.inputs);
        z.source = n.source;
        for (let k in l.p) if (k.startsWith(id)) l.p[z.id + k.slice(10)] = clone(l.p[k]);
        refresh();
      },
    ],
    [
      "删除节点",
      () => {
        history();
        let l = sel();
        l.nodes = l.nodes.filter((n) => n.id != id);
        for (let n of l.nodes) for (let k in n.inputs) if (n.inputs[k] == id) delete n.inputs[k];
        refresh();
      },
    ],
  ]);
}
function copyBranch() {
  let l = sel(),
    arr = l.nodes.filter((n) => nodeSel.includes(n.id));
  if (!arr.length) return;
  history();
  let ids = Object.fromEntries(arr.map((a) => [a.id, uid()])),
    group = uid();
  for (let a of arr) {
    let n = clone(a);
    n.id = ids[a.id];
    n.x += 45;
    n.y += 54;
    if (a.group) n.group = group;
    for (let k in n.inputs) n.inputs[k] = ids[n.inputs[k]] || n.inputs[k];
    for (let k of Object.keys(l.p))
      if (k.startsWith(a.id)) {
        let z = n.id + k.slice(10);
        l.p[z] = clone(l.p[k]);
        if (l.expr[k]) l.expr[z] = l.expr[k];
        if (l.keys[k]) l.keys[z] = l.keys[k].map((key) => ({ ...clone(key), id: uid() }));
      }
    l.nodes.push(n);
  }
  nodeSel = Object.values(ids);
  refresh();
}
function compactGroup(id) {
  history();
  for (let n of sel().nodes) if (n.group == id) n.compact = !n.compact;
  nodes();
}
