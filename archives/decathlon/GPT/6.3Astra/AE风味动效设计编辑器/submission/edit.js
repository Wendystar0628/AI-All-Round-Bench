"use strict";
let draft = [],
  handles = [],
  bounds = [],
  draftLayer,
  maskMode = false;
const screenPoint = (p, three) => {
    if (!three) return p.toArray();
    p.y *= -1;
    p.project(mainCamera);
    return [((p.x + 1) * C.w) / 2, ((1 - p.y) * C.h) / 2, p.z];
  },
  projectPoint = (l, p, t = time) => screenPoint(vec(p).applyMatrix4(world(l, t)), is3(l)),
  compPoint = (e) => {
    let r = overlay.getBoundingClientRect();
    return [((e.clientX - r.left) * C.w) / r.width, ((e.clientY - r.top) * C.h) / r.height];
  },
  ray = (p) => {
    let r = new T.Raycaster();
    r.setFromCamera({ x: (p[0] * 2) / C.w - 1, y: 1 - (p[1] * 2) / C.h }, mainCamera);
    return r;
  };
function unproject(p, m, three, z = 0) {
  let inv = m.clone().invert();
  if (!three) return new V(...p, z).applyMatrix4(inv).toArray();
  let r = ray(p).ray.applyMatrix4(flip).applyMatrix4(inv);
  return r.at((z - r.origin.z) / (r.direction.z || 0.001), new V()).toArray();
}
// Invert the projected deformed surface with a damped two-dimensional solve.
function onSurface(l,p,z=0,includePins=true,initial){
  let w=world(l),q=initial?.slice(0,2)||unproject(p,w,is3(l),z).slice(0,2),
  warp=deformer(l,time,[],includePins)
  if(!warp)return unproject(p,w,is3(l),z).slice(0,2)
  let sample=(u,v)=>screenPoint(warp(u,v,z).applyMatrix4(w),is3(l))
  let best=q,err=Infinity
  for(let i=0;i<16;i++){
    let [u,v]=q,a=sample(u,v),gap=dist(a,p)
    if(gap<err){err=gap;best=q}
    if(gap<.003)break
    let x=minus(sample(u+.05,v),a),y=minus(sample(u,v+.05),a),e=minus(p,a),det=x[0]*y[1]-x[1]*y[0]
    if(Math.abs(det)<1e-10)break
    let du=.05*(e[0]*y[1]-e[1]*y[0])/det,dv=.05*(x[0]*e[1]-x[1]*e[0])/det
    let f=Math.min(1,100/Math.max(.001,Math.hypot(du,dv)))
    q=[u+f*du,v+f*dv]
  }
  return best
}
function setTool(k) {
  draft = [];
  tool = k;
  helpers = true;
  shell();
  guides();
  overlay.style.cursor = k == "select" ? "default" : k == "hand" ? "grab" : "crosshair";
}
function guides() {
  let x = ctx(overlay),
    s = overlay.width / C.w,
    d = C.w / overlay.getBoundingClientRect().width;
  x.resetTransform();
  x.clearRect(0, 0, overlay.width, overlay.height);
  x.scale(s, s);
  handles = [];
  bounds = [];
  function line(ps, color = "#ffad65", closed = false) {
    if (!ps.length) return;
    x.strokeStyle = color;
    x.lineWidth = d;
    x.stroke(path2([contour(ps, closed)]));
  }
  function dot(p, data, col = "#ffad65", r = 4, circle = false) {
    if (!isFinite(p[0]) || !isFinite(p[1])) return;
    x.beginPath();
    if (circle) x.arc(p[0], p[1], d * r, 0, 7);
    else x.rect(p[0] - d * r, p[1] - d * r, 2 * r * d, 2 * r * d);
    x.fillStyle = col;
    x.fill();
    x.strokeStyle = "#191a1f";
    x.lineWidth = d;
    x.stroke();
    if (data) handles.push({ ...data, p });
  }
  if (grid) {
    for (let i = 1; i < 16; i++)
      line(
        [
          [(C.w * i) / 16, 0],
          [(C.w * i) / 16, C.h],
        ],
        "#ffffff26",
      );
    for (let i = 1; i < 10; i++)
      line(
        [
          [0, (C.h * i) / 10],
          [C.w, (C.h * i) / 10],
        ],
        "#ffffff26",
      );
  }
  if (!helpers || playing || exporting) return;
  for (let id of S) {
    let l = by(id);
    if (!l || !visible(l, time)) continue;
    let g = (k) => val(l, k),
      geo = ["shape", "text", "solid"].includes(l.type),
      geometryData=geo?geometry(l,time):null,paths=geometryData?.paths||[],
      warped=(p)=>geometryData?.deform?projectPoint(l,geometryData.deform(p[0],p[1],z).toArray()):to(p),
      z = geo && is3(l) ? g("depth") / 2 : 0,
      to = (p) => projectPoint(l, [p[0], p[1], p[2] ?? z]),
      origin = to([0, 0, 0]),
      col = colors[l.type],
      anc = to(g("anchor"));
    if (l.type == "camera") {
      let tar = vec(g("target")).applyMatrix4(parentM(l, time)),
        target = screenPoint(tar.clone(), true);
      if (cameraMode == "active") {
        origin = [C.w / 2, C.h / 2];
        line(
          [
            [30, 30],
            [C.w - 30, 30],
            [C.w - 30, C.h - 30],
            [30, C.h - 30],
          ],
          col,
          true,
        );
      } else {
        let cp = new V().applyMatrix4(world(l)),
          dir = tar.clone().sub(cp).normalize(),
          r = dir
            .clone()
            .cross(new V(0, 1, 0))
            .normalize(),
          u = dir.clone().cross(r).normalize(),
          a = Math.tan((rad * g("fov")) / 2) * 420;
        let ps = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([x, y]) =>
          screenPoint(
            cp
              .clone()
              .addScaledVector(dir, 420)
              .addScaledVector(r, (a * x * C.w) / C.h)
              .addScaledVector(u, a * y),
            true,
          ),
        );
        line(ps, col, true);
        for (let p of ps) line([origin, p], col);
        dot(origin, { l, mode: "move" }, col, 7, true);
        line([origin, target], col);
      }
      dot(target, { l, mode: "target" }, col, 6, true);
      continue;
    }
    if (l.type == "field" || l.type == "light" || l.type == "particle" || l.type == "null") {
      let r = l.type == "field" ? g("range") * 2 : d * 35;
      line(ellipse(r, r).pts.map(to), col, true);
      dot(origin, { l, mode: "move" }, col, 6, true);
      if (l.type == "light") {
        let target = screenPoint(vec(g("target")).applyMatrix4(parentM(l, time)), true);
        line([origin, target], col);
        dot(target, { l, mode: "target" }, col, 5, true);
      }
    }
    for(let e of l.emitters||[])if(e.on){
        let vz=g(e.id+"origin"),point=to(vz)
        line([origin,point],"#ed8165aa")
        dot(point,{l,id:e.id,mode:"emitter",z:vz[2]},col,6,true)
    }
    let a = l.keys.position;
    if (a?.length) {
      let b = [];
      for (let i = 0; i < a.length - 1; i++)
        for (let j = 0; j < 55; j++) {
          let t = mix(a[i].t, a[i + 1].t, j / 55);
          b.push(screenPoint(vec(val(l, "position", t)).applyMatrix4(parentM(l, t)), is3(l)));
        }
      b.push(screenPoint(vec(a.at(-1).v).applyMatrix4(parentM(l, a.at(-1).t)), is3(l)));
      line(b, "#83b9ff");
      for (let k of a) {
        let f = (v) =>
            screenPoint(
              vec(plus(v, minus(val(l, "position", k.t), k.v))).applyMatrix4(parentM(l, k.t)),
              is3(l),
            ),
          p = f(k.v);
        for (let side of ["left", "right"])
          if (k[side]) {
            let h = f(plus(k.v, k[side]));
            line([p, h]);
            dot(h, { l, k, side, mode: "spatial" }, "#ffffff", 4, true);
          }
        dot(p, { l, k, mode: "spatial" }, "#86c3ff", 4);
      }
    }
    if (l.type == "comp" && comp(l.ref)) paths = [rect(comp(l.ref).w, comp(l.ref).h)];
    if (paths.length) {
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity;
      for (let path of paths)
        for (let [u, v] of path.pts) {
          x0 = Math.min(u, x0);
          x1 = Math.max(u, x1);
          y0 = Math.min(v, y0);
          y1 = Math.max(v, y1);
        }
      let corners = [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
        ].map(to),
        m = mix(corners[0], corners[1], 0.5),
        h = plus(m, mul(minus(m, origin), (24 * d) / Math.max(1, dist(m, origin))));
      line(corners, col, true);
      line([h, m], col);
      dot(h, { l, mode: "rotate" }, col, 5, true);
      corners.forEach((p) => dot(p, { l, mode: "scale" }, col));
      bounds.push({ l, corners });
    }
    if (is3(l))
      for (let [i, col] of ["#ff6471", "#57d4ac", "#6a9eff"].entries()) {
        let v = [0, 0, 0];
        v[i] = 96 * d;
        let p = to(plus(g("anchor"), v));
        line([anc, p], col);
        dot(p, { l, mode: "axis", axis: i, from: anc }, col, 4, true);
      }
    dot(anc, { l, mode: tool == "anchor" ? "anchor" : "move" }, "#fff", 4, true);
    for (let pin of l.pins) {
      let p = warped(pin.base);
      if(tool=="pin"||prop.startsWith(pin.id)){
        let radius=g(pin.id+"range"),u=pin.base
        x.setLineDash([5*d,5*d]);line(ellipse(radius*2,radius*2).pts.map(v=>warped(plus(u,v))),"#ffc342b0",true);x.setLineDash([])
        line([to(u),p],"#ffc342aa")
      }
      dot(p, { l, mode: "pin", id: pin.id, z }, "#ffc342", 6, true);
    }
    for (let m of l.masks) {
      let a = (k) => g(m.id + k),
        ps =
          m.type == "path"
            ? flatten(a("path"))
            : m.type == "ellipse"
              ? ellipse(...a("size"))
              : rect(...a("size"));
      line(
        ps.pts.map((p) => to(plus(p, a("move")))),
        "#8af5ce",
        true,
      );
      dot(to(a("move")), { l, mode: "mask", id: m.id, z }, "#8af5ce", 5);
      if (m.type == "path")
        a("path").forEach((pt, i) => {
          let v = plus(pt.slice(0, 2), a("move"));
          dot(to(v), { l, mode: "vertex", id: m.id + "path", i, j: 0, z, off: a("move") }, "#8af5ce", 4);
          for (let j of [2, 4])
            if (pt[j] || pt[j + 1]) {
              let b = plus(v, pt.slice(j, j + 2));
              line([to(v), to(b)]);
              dot(
                to(b),
                { l, mode: "vertex", id: m.id + "path", i, j, z, off: a("move") },
                "#8af5ce",
                3,
                true,
              );
            }
        });
      else {
        let u = plus(a("move"), mul(a("size"), 0.5));
        dot(to(u), { l, mode: "msize", id: m.id, z }, "#8af5ce", 4);
      }
    }
    if (l.showMesh && geo) {
      let mesh = meshGeo(l, time, geometry(l, time)),
        a = mesh.attributes.position;
      x.globalAlpha = 0.38;
      for (let j = 0; j < a.count; j += 3) {
        if (mesh.attributes.normal.getZ(j) < 0.9) continue;
        let v = [j, j + 1, j + 2].map((i) => to([a.getX(i), -a.getY(i), is3(l) ? a.getZ(i) : 0]));
        line(v, "#7ac9ff", true);
      }
      x.globalAlpha = 1;
      mesh.dispose();
    }
    if (l.shape == "path")
      for (let a of l.paths) {
        let arr = g(a.id);
        line(densify([flatten(arr,a.closed)])[0].pts.map(warped),col,a.closed);
        arr.forEach((p, i) => {
          let f = warped(p.slice(0, 2));
          for (let j of [2, 4])
            if (p[j] || p[j + 1]) {
              let h = warped(plus(p.slice(0, 2), p.slice(j, j + 2)));
              line([f, h]);
              dot(h, { l, mode: "vertex", id: a.id, i, j, z }, "#a7cbff", 3, true);
            }
          dot(f, { l, mode: "vertex", id: a.id, i, j: 0, z }, "#fff", 3);
        });
      }
  }
  if (draft.length) {
    let f = (p) => (draftLayer ? projectPoint(draftLayer, p.slice(0, 2)) : p.slice(0, 2));
    line(flatten(draft, false).pts.map(f));
    for (let p of draft) {
      dot(f(p), null, "#fff");
      line([f(plus(p.slice(0, 2), p.slice(2, 4))), f(plus(p.slice(0, 2), p.slice(4)))]);
    }
  }
}
function pickLayer(p) {
  let nearest = ray(p)
    .intersectObjects(pick, false)
    .find((r) => {
      let data = r.object.userData,
        mask=data.screenMask;
      let a=r.object.geometry.attributes.color
      if(a&&a.getW(r.face.a)<.002)return false
      if(!mask&&(data.l.masks.length||data.l.matte))mask=masks(data.l,time,C,screen.width,screen.height,new Set([C]));
      return (
        !data.l.lock &&
        (!mask ||
          ctx(mask).getImageData(
            Math.floor((p[0] * mask.width) / C.w),
            Math.floor((p[1] * mask.height) / C.h),
            1,
            1,
          ).data[3] > 4)
      );
    })?.object.userData.l;
  for (let {l,group} of stackAt(C,time)) {
    if (group?.lock || l.lock || !visible(l, time) || val(l, "opacity") <= 0) continue;
    if (is3(l)) {
      if (nearest == l) return group||l;
      continue;
    }
    if (["shape", "text", "comp", "texture"].includes(l.type)) {
      let q = unproject(p, world(l), false),
        b = comp(l.ref),
        path = path2(
          l.type == "comp" && b
            ? [rect(b.w, b.h)]
            : l.type == "texture"
              ? [rect(C.w, C.h)]
              : geometry(l, time).paths,
        ),
        x = ctx(overlay);
      x.save();
      x.resetTransform();
      x.lineWidth = Math.max(6, val(l, "line"));
      let hit = (l.filled!==false&&x.isPointInPath(path, q[0], q[1], "nonzero")) || (val(l,"line")>0&&x.isPointInStroke(path, q[0], q[1]));
      x.restore();
      if (hit) {
        if (l.masks.length || l.matte) {
          let mask = masks(l, time, C, screen.width, screen.height, new Set([C]));
          if (
            !ctx(mask).getImageData(
              Math.floor((p[0] * mask.width) / C.w),
              Math.floor((p[1] * mask.height) / C.h),
              1,
              1,
            ).data[3]
          )
            continue;
        }
        return group||l;
      }
    }
  }
}
function finishPath(closed) {
  if (draft.length < 2) {
    draft = [];
    guides();
    return;
  }
  let pts = draft;
  draft = [];
  if (maskMode) {
    addMask("path", pts);
    setTool("select");
    return;
  }
  let l = draftLayer;
  if (!l) {
    l = addLayer("shape");
    pts = pts.map(([x, y, ...a]) => [x - C.w / 2, y - C.h / 2, ...a]);
    l.shape = "path";
    l.filled = closed;
    l.p.line = closed ? 0 : 6;
  } else history();
  let id = uid();
  l.paths.push({ id, closed });
  l.p[id] = pts;
  setTool("select");
  refresh();
}
function addPoint(e, p) {
  if (!draft.length) {
    maskMode = tool == "mask";
    draftLayer = maskMode || (sel()?.shape == "path" && !e.shiftKey) ? sel() : null;
    if (maskMode && !draftLayer) return toast("请选择图层");
  }
  let q = (a) => (draftLayer ? unproject(a, world(draftLayer), is3(draftLayer)).slice(0, 2) : a),
    pt = q(p);
  if (draft.length > 2 && dist(pt, draft[0]) < (C.w / overlay.offsetWidth) * 10) return finishPath(true);
  let v = [...pt, 0, 0, 0, 0];
  draft.push(v);
  guides();
  drag(e, (b) => {
    let [x, y] = minus(q(compPoint(b)), pt);
    v.splice(2, 4, -x, -y, x, y);
    guides();
  });
}
function onView(p, m, three, ref) {
  if (!three) return unproject(p, m, false, ref[2]);
  let q = vec(ref).applyMatrix4(m).applyMatrix4(flip),
    plane = new T.Plane().setFromNormalAndCoplanarPoint(mainCamera.getWorldDirection(new V()), q),
    v = ray(p).ray.intersectPlane(plane, new V());
  return v ? v.applyMatrix4(flip).applyMatrix4(m.clone().invert()).toArray() : ref;
}
function moveHandle(e, h, p) {
  let { l, mode, id, k } = h;
  if (l.lock) return;
  let t = k?.t ?? time,
    w = world(l, t),
    parent = parentM(l, t),
    three = is3(l),
    g = (k) => val(l, k, t),
    position = g("position"),
    anchor = g("anchor"),
    origin = projectPoint(l, anchor),
    start = onView(p, parent, three, position),
    angle = (a) => Math.atan2(a[1] - origin[1], a[0] - origin[0]) / rad,
    scale = g("scale"),
    rotation = g("rotation"),
    points = mode == "vertex" ? clone(g(id)) : null;
  let others = S.map((id) => by(id))
    .filter((b) => b && b != l && !b.lock && !S.includes(b.parent))
    .map((b) => [b, val(b, "position"), parentM(b, t)]);
  let moved = false;
  drag(
    e,
    (b, dx, dy) => {
      if (!moved && Math.abs(dx) + Math.abs(dy) < 2) return;
      if (!moved) history();
      moved = true;
      let a = compPoint(b),
        q = onView(a, parent, three, position),
        local = unproject(a, w, three, h.z || 0),
        d = minus(q, start);
      switch (mode) {
        case "move":
          set(l, "position", plus(position, d));
          for (let [z, v, m] of others)
            set(z, "position", plus(v, minus(onView(a, m, is3(z), v), onView(p, m, is3(z), v))));
          break;
        case "axis": {
          let v = minus(h.p, h.from),
            u = minus(a, p),
            f = (u[0] * v[0] + u[1] * v[1]) / (v[0] ** 2 + v[1] ** 2 || 1),
            offset = [0, 0, 0];
          offset[h.axis] = ((96 * C.w) / overlay.offsetWidth) * f;
          set(
            l,
            "position",
            vec(plus(anchor, offset)).applyMatrix4(w).applyMatrix4(parent.clone().invert()).toArray(),
          );
          break;
        }
        case "scale": {
          let f = dist(a, origin) / Math.max(1, dist(p, origin));
          set(l, "scale", mul(scale, [f, f, three ? f : 1]));
          break;
        }
        case "rotate":
          set(l, "rotation", rotation + angle(a) - angle(p));
          break;
        case "anchor": {
          let n = unproject(a, w, three, anchor[2]);
          set(l, "anchor", n);
          set(l, "position", vec(n).applyMatrix4(w).applyMatrix4(parent.clone().invert()).toArray());
          break;
        }
        case "target":
          set(l, "target", onView(a, parent, true, g("target")));
          break;
        case "spatial":
          if (h.side) k[h.side] = minus(unproject(a, parent, three, k.v[2] + k[h.side][2]), k.v);
          else k.v = plus(k.v,minus(q,g("position")));
          invalidate();
          break;
        case "emitter":set(l,id+"origin",onView(a,w,true,g(id+"origin")));break
        case "pin":
          prop=id+"pin";set(l,prop,onSurface(l,a,h.z,false));
          break;
        case "msize":
          set(l, id + "size", mul(minus(local.slice(0, 2), g(id + "move")), 2).map(Math.abs));
          break;
        case "mask":
          set(l, id + "move", local.slice(0, 2));
          break;
        case "vertex": {
          if(h.off)local=minus(local.slice(0,2),h.off);else local=onSurface(l,a,h.z,true,h.j?plus(points[h.i].slice(0,2),points[h.i].slice(h.j,h.j+2)):points[h.i]);
          let arr = clone(points),
            pt = arr[h.i],
            v = minus(local.slice(0, 2), pt.slice(0, 2));
          if (h.j) pt.splice(h.j, 2, ...v);
          else if (b.altKey) pt.splice(2, 4, ...mul(v, -1), ...v);
          else pt.splice(0, 2, ...local.slice(0, 2));
          set(l, id, arr);
          break;
        }
      }
      draw();
      syncProps();
      syncTime();
    },
    () => {
      if (moved) refresh();
    },
  );
}
overlay.onpointerdown = (e) => {
  if (exporting) return;
  stop();
  let p = compPoint(e),
    l = sel();
  if (tool == "hand" || e.button == 1) {
    let start = pan;
    return drag(e, (_, x, y) => {
      pan = plus(start, mul([x, y], 1 / uiScale()));
      layout();
    });
  }
  if (tool == "pen" || tool == "mask") return addPoint(e, p);
  if (tool == "text") {
    let z = addLayer("text");
    z.p.position = [...p, 0];
    z.p.font = 120;
    setTool("select");
    refresh();
    $("#ins textarea").select();
    return;
  }
  if (tool == "rect" || tool == "ellipse") {
    let z = addLayer("shape");
    z.shape = tool;
    z.p.position = [...p, 0];
    drag(
      e,
      (b) => {
        let a = compPoint(b),
          [u, v] = minus(a, p);
        if (b.shiftKey) v = Math.sign(v) * Math.abs(u);
        z.p.position = [p[0] + u / 2, p[1] + v / 2, 0];
        z.p.size = [Math.abs(u), Math.abs(v)];
        draw();
        syncProps();
      },
      () => {
        setTool("select");
        refresh();
      },
    );
    return;
  }
  if(tool=="pin"&&l&&!l.lock){
    let activePin=handles.find(h=>h.mode=="pin"&&dist(h.p,p)<9*C.w/overlay.getBoundingClientRect().width)
    if(activePin)return moveHandle(e,activePin,p)
    if(!["text","shape","solid"].includes(l.type))return toast("请先选中可变形的图形或文字")
    let id = uid(),
      pt=onSurface(l,p,is3(l)?val(l,"depth")/2:0);
    history();
    l.pins.push({id,base:pt});prop=id+"pin";
    Object.assign(l.p, { [id + "pin"]: pt, [id + "turn"]: 0, [id + "factor"]: 100, [id + "range"]: 250 });
    refresh();
    return;
  }
  let h = handles
    .slice()
    .reverse()
    .find((h) => dist(h.p, p) < (9 * C.w) / overlay.offsetWidth);
  if (h && tool == "select") {
    if (h.k) {
      trackSel = [h.k.id];
      timeline();
      if (e.button) return keyMenu(e);
    }
    return moveHandle(e, h, p);
  }
  if (!l || tool == "select") {
    l = pickLayer(p);
    if (!l) return selectLayer(null);
    if (e.shiftKey || !S.includes(l.id) || !helpers) selectLayer(l.id, e);
  }
  if (l) moveHandle(e, { l, mode: tool == "select" ? "move" : tool }, p);
};
$("#stage").onwheel = (e) => {
  zoom = clamp(zoom * (e.deltaY > 0 ? 0.9 : 1.1), 0.25, 6);
  layout();
  guides();
  shell();
};
