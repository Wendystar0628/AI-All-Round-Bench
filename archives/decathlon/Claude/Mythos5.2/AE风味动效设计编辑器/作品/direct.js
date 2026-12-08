import * as T from "./lib/three.module.min.js";
import { world } from "./simulation.js";
import { keyed, clamp, id, copy } from "./model.js";
import { shapePoints } from "./geometry.js";
export function direct(A) {
  let svg = A.$("#handles"),
    pathSession = null,
    maskSession = null;
  const dot = (x, y, r, col, tag = "", square = false) =>
    square
      ? '<rect x="' +
        (x - r) +
        '" y="' +
        (y - r) +
        '" width="' +
        2 * r +
        '" height="' +
        2 * r +
        '" fill="' +
        col +
        '" stroke="#182023" stroke-width="1" ' +
        tag +
        "/>"
      : '<circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="' +
        r +
        '" fill="' +
        col +
        '" stroke="#192023" stroke-width="1" ' +
        tag +
        "/>";
  let norm = (e) => {
      let r = svg.getBoundingClientRect();
      return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    },
    lc = (l, e, z = 0) => A.preview.screenLocal(A.c, l, A.t, ...norm(e), z),
    proj = (l, t, pt) => {
      let a = A.preview.projectPoint(A.c, l, t, pt),
        r = svg.getBoundingClientRect();
      return [a[0] * r.width, a[1] * r.height];
    },
    line = (a, b, color, dash = "") =>
      '<line x1="' +
      a[0] +
      '" y1="' +
      a[1] +
      '" x2="' +
      b[0] +
      '" y2="' +
      b[1] +
      '" stroke="' +
      color +
      '" stroke-width="1" stroke-dasharray="' +
      dash +
      '"/>';
  function updatePath(l, paths) {
    l.paths = copy(paths);
    if (l.pathKeys?.length) {
      let k = l.pathKeys.find((k) => Math.abs(k.t - A.t) < 0.001);
      if (k) k.paths = copy(paths);
      else l.pathKeys.push({ t: A.t, paths: copy(paths) });
      l.pathKeys.sort((a, b) => a.t - b.t);
    }
  }
  A.startPath = (l) => {
    pathSession = { l: l.id, index: (l.paths || []).length };
    maskSession = null;
  };
  A.editMask = (m) => {
    maskSession = m.id;
    A.guide = true;
    A.changeTool("move");
    A.notify("拖动画布上的蒙版顶点");
  };
  A.finishPath = () => {
    if (!pathSession) return;
    pathSession = null;
    A.changeTool("pointer");
    A.refresh(true);
  };
  A.handles = () => {
    let c = A.c,
      l = A.l,
      r = svg.getBoundingClientRect(),
      w = r.width,
      h = r.height,
      out = "";
    if (w < 2 || !A.preview.current) return;
    svg.setAttribute("viewBox", "0 0 " + w + " " + h);
    if (A.grid) {
      for (let j = 1; j < 10; j++)
        out +=
          line([(j * w) / 10, 0], [(j * w) / 10, h], "#ddd5", "2 5") +
          line([0, (j * h) / 10], [w, (j * h) / 10], "#ddd5", "2 5");
    }
    if (l && A.guide && !A.exp) {
      let pivot = proj(l, A.t, [A.v(l, "ax"), A.v(l, "ay"), A.v(l, "az")]),
        e = A.preview.engine(c).objects.get(l.id);
      if (e && ["shape", "text", "solid", "comp"].includes(l.type)) {
        let box;
        if (e.geometry?.attributes.position) {
          e.geometry.computeBoundingBox();
          box = e.geometry.boundingBox;
        } else if (e.isGroup) {
          let xs = A.v(l, "width") / 2,
            ys = A.v(l, "height") / 2;
          box = new T.Box3(
            new T.Vector3(-xs, -ys, 0),
            new T.Vector3(xs, ys, A.v(l, "depth")),
          );
        }
        if (box && !box.isEmpty()) {
          let { min: a, max: b } = box,
            z = b.z,
            ps = [
              [a.x, a.y, z],
              [b.x, a.y, z],
              [b.x, b.y, z],
              [a.x, b.y, z],
            ].map((pt) => proj(l, A.t, pt));
          out +=
            '<polygon points="' +
            ps.map((a) => a.join(",")).join(" ") +
            '" fill="none" stroke="#ebb186" stroke-width=".9" stroke-dasharray="5 3"/>' +
            ps
              .map((a) =>
                dot(...a, 2.8, "#f5b483", 'data-handle="scale"', true),
              )
              .join("");
          let m = [(ps[2][0] + ps[3][0]) / 2, (ps[2][1] + ps[3][1]) / 2],
            dx = m[0] - pivot[0],
            dy = m[1] - pivot[1],
            dist = Math.hypot(dx, dy) || 1,
            rot = [m[0] + (dx / dist) * 16, m[1] + (dy / dist) * 16];
          out +=
            line(m, rot, "#f5b483") +
            dot(...rot, 3.2, "#eeb185", 'data-handle="rotate"');
        }
      }
      out +=
        line([pivot[0] - 7, pivot[1]], [pivot[0] + 7, pivot[1]], "#ede0cb") +
        line([pivot[0], pivot[1] - 7], [pivot[0], pivot[1] + 7], "#ede0cb") +
        dot(...pivot, 3, "#e49a65", 'data-handle="anchor"');
      if (l.type === "field") {
        let rad = A.v(l, "radius"),
          pts = Array.from({ length: 64 }, (_, i) =>
            proj(l, A.t, [
              Math.cos((i * Math.PI) / 32) * rad,
              Math.sin((i * Math.PI) / 32) * rad,
              0,
            ]),
          );
        out +=
          '<polygon points="' +
          pts.map((p) => p.join(",")).join(" ") +
          '" fill="#b399d714" stroke="#b399d7" stroke-dasharray="4 3"/>';
      }
      for (let a of c.layers.filter(
        (a) => a.visible && ["light", "camera", "field"].includes(a.type),
      )) {
        let p = proj(a, A.t, [0, 0, 0]);
        if (
          p.every(Number.isFinite) &&
          p[0] > 0 &&
          p[0] < w &&
          p[1] > 0 &&
          p[1] < h
        )
          out +=
            dot(...p, 4, a.color, 'data-object="' + a.id + '"') +
            '<text x="' +
            (p[0] + 7) +
            '" y="' +
            (p[1] - 4) +
            '" fill="' +
            a.color +
            '">' +
            A.esc(a.name) +
            "</text>";
      }
      let times = [
        ...new Set(
          [...(l.keys.x || []), ...(l.keys.y || []), ...(l.keys.z || [])].map(
            (k) => k.t,
          ),
        ),
      ].sort((a, b) => a - b);
      if (times.length) {
        let path = [],
          anchor = [A.v(l, "ax"), A.v(l, "ay"), A.v(l, "az")];
        for (let i = 0; i <= 80; i++) {
          let t = times[0] + ((times.at(-1) - times[0]) * i) / 80;
          path.push(proj(l, t, anchor));
        }
        out +=
          '<polyline points="' +
          path.map((p) => p.join(",")).join(" ") +
          '" stroke="#e2b38b" fill="none"/>';
        for (let t of times) {
          let p = proj(l, t, anchor);
          out += dot(...p, 4, "#eac099", 'data-move-time="' + t + '"', true);
          let k = l.keys.x?.find((k) => Math.abs(k.t - t) < 0.001);
          if (k?.spatial) {
            for (let side of ["sin", "sout"]) {
              let handle = k[side] || [0, 0],
                parent = c.layers.find((a) => a.id === l.parent),
                pt = proj(parent, t, [
                  A.v(l, "x", t) + handle[0],
                  A.v(l, "y", t) + handle[1],
                  A.v(l, "z", t),
                ]);
              out +=
                line(p, pt, "#96b9d0") +
                dot(
                  ...pt,
                  3,
                  "#91bdde",
                  'data-tangent="' + t + ":" + side + '"',
                );
            }
          }
        }
      }
      for (let pin of l.pins || []) {
        let p = proj(l, A.t, [
          pin.x + A.v(l, pin.id + "x"),
          pin.y + A.v(l, pin.id + "y"),
          A.v(l, "depth"),
        ]);
        out += dot(...p, 4, "#b9e6a9", 'data-pin="' + pin.id + '"');
      }
      if (l.shape === "path")
        shapePoints(l, A.t).forEach((contour, ci) =>
          contour.forEach((pt, pi) => {
            let p = proj(l, A.t, [pt[0], pt[1], 0.1]);
            out += dot(
              ...p,
              3.3,
              "#a7d8ba",
              'data-pt="' + ci + ":" + pi + '"',
              true,
            );
            for (let j of [2, 4]) {
              if (!pt[j] && !pt[j + 1]) continue;
              let h = proj(l, A.t, [pt[0] + pt[j], pt[1] + pt[j + 1], 0.1]);
              out +=
                line(p, h, "#8db3a2") +
                dot(
                  ...h,
                  2.7,
                  "#adcbc0",
                  'data-pt="' + ci + ":" + pi + ":" + j + '"',
                );
            }
          }),
        );
      let m = l.masks.find((m) => m.id === maskSession);
      if (m) {
        let pts = (
          shapePoints({ paths: [m.points], pathKeys: m.pathKeys }, A.t)[0] || []
        ).map((p) =>
          proj(l, A.t, [
            p[0] + A.v(l, m.id + "x"),
            p[1] + A.v(l, m.id + "y"),
            0,
          ]),
        );
        out +=
          '<polygon points="' +
          pts.map((p) => p.join(",")).join(" ") +
          '" fill="none" stroke="#b9a8e8"/>' +
          pts
            .map((p, i) => dot(...p, 4, "#b9a8e8", 'data-maskpt="' + i + '"'))
            .join("");
      }
    }
    svg.innerHTML = out;
  };
  function drag(e, fn, done) {
    let move = (ev) => fn(ev),
      up = (ev) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        done?.(ev);
      };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
  function redraw() {
    A.preview.invalidate();
    A.draw();
  }
  svg.onpointerdown = (e) => {
    if (e.button !== 0 || A.exp) return;
    let d = e.target.dataset,
      l = A.l,
      c = A.c,
      t = A.t;
    let key = (l, p, v, at = A.t) => keyed(l, p, at, v);
    if (d.object) {
      A.select(d.object);
      return;
    }
    if (A.tool === "pen") {
      if (d.pt && pathSession && d.pt.split(":")[1] === "0") {
        A.finishPath();
        return;
      }
      if (!pathSession || l?.id !== pathSession.l) {
        if (!l || l.type !== "shape" || l.shape !== "path") {
          l = A.add("shape", {
            shape: "path",
            paths: [],
            closed: true,
            props: { stroke: 3 },
          });
          A.tool = "pen";
        }
        A.startPath(l);
      }
      if (l.locked) return;
      let p = lc(l, e),
        idx = pathSession.index;
      A.begin();
      let ps = copy(shapePoints(l, t));
      ps[idx] ??= [];
      ps[idx].push([p[0], p[1], 0, 0, 0, 0]);
      let node = ps[idx].at(-1);
      updatePath(l, ps);
      A.guide = true;
      redraw();
      drag(
        e,
        (ev) => {
          let q = lc(l, ev);
          node[4] = q[0] - p[0];
          node[5] = q[1] - p[1];
          node[2] = -node[4];
          node[3] = -node[5];
          updatePath(l, ps);
          redraw();
        },
        () => A.refresh(true),
      );
      return;
    }
    if (d.pt) {
      let [i, j, h] = d.pt.split(":").map(Number);
      if (!l || l.locked) return;
      A.begin();
      let paths = copy(shapePoints(l, t)),
        p = paths[i][j];
      drag(
        e,
        (ev) => {
          let q = lc(l, ev);
          if (h) {
            p[h] = q[0] - p[0];
            p[h + 1] = q[1] - p[1];
          } else if (ev.altKey) {
            p[4] = q[0] - p[0];
            p[5] = q[1] - p[1];
            p[2] = -p[4];
            p[3] = -p[5];
          } else {
            p[0] = q[0];
            p[1] = q[1];
          }
          updatePath(l, paths);
          redraw();
        },
        () => A.refresh(true),
      );
      return;
    }
    if (d.maskpt != null) {
      let m = l.masks.find((m) => m.id === maskSession);
      if (!m || l.locked) return;
      A.begin();
      drag(
        e,
        (ev) => {
          let p = lc(l, ev);
          m.points[+d.maskpt] = [
            p[0] - A.v(l, m.id + "x"),
            p[1] - A.v(l, m.id + "y"),
          ];
          if (m.pathKeys?.length) {
            let k = m.pathKeys.find((k) => Math.abs(k.t - A.t) < 0.001);
            if (k) k.paths = [copy(m.points)];
            else {
              m.pathKeys.push({ t: A.t, paths: [copy(m.points)] });
              m.pathKeys.sort((a, b) => a.t - b.t);
            }
          }
          redraw();
        },
        () => A.refresh(true),
      );
      return;
    }
    if (d.pin && l && !l.locked) {
      let pin = l.pins.find((p) => p.id === d.pin);
      A.begin();
      drag(
        e,
        (ev) => {
          let q = lc(l, ev, A.v(l, "depth"));
          key(l, pin.id + "x", q[0] - pin.x);
          key(l, pin.id + "y", q[1] - pin.y);
          redraw();
        },
        () => A.refresh(true),
      );
      return;
    }
    if (d.moveTime || d.tangent) {
      if (l.locked) return;
      let [tt, side] = (d.tangent || d.moveTime).split(":"),
        at = +tt,
        parent = c.layers.find((a) => a.id === l.parent);
      A.begin();
      drag(
        e,
        (ev) => {
          let q = A.preview.screenLocal(
            c,
            parent,
            at,
            ...norm(ev),
            A.v(l, "z", at),
          );
          if (side) {
            let dx = q[0] - A.v(l, "x", at),
              dy = q[1] - A.v(l, "y", at);
            for (let p of ["x", "y"]) {
              let k = l.keys[p]?.find((k) => Math.abs(k.t - at) < 0.001);
              if (k) {
                k.spatial = true;
                k[side] = [dx, dy];
              }
            }
          } else {
            key(l, "x", q[0], at);
            key(l, "y", q[1], at);
          }
          redraw();
        },
        () => A.refresh(true),
      );
      return;
    }
    let hit = A.preview.pick(c, t, ...norm(e)),
      mode = d.handle || A.tool;
    if (!d.handle && (mode === "pointer" || !l)) {
      if (!hit) {
        A.select([]);
        return;
      }
      if (hit !== l?.id || e.shiftKey) {
        A.select(
          e.shiftKey ? [hit, ...A.selected.filter((i) => i !== hit)] : hit,
        );
        l = A.l;
      }
    }
    if (!l || l.locked) return;
    A.guide = true;
    A.handles();
    if (mode === "pin") {
      let q = lc(l, e, A.v(l, "depth"));
      A.edit(() => {
        let p = { id: id(), x: q[0], y: q[1], radius: 80 };
        l.pins.push(p);
        for (let [k, v] of [
          ["x", 0],
          ["y", 0],
          ["r", 0],
          ["s", 100],
        ])
          l.props[p.id + k] = v;
      });
      return;
    }
    let m = world(c, l, t),
      parent = c.layers.find((k) => k.id === l.parent),
      pm = parent ? world(c, parent, t) : new T.Matrix4();
    if (l.basis) pm.multiply(new T.Matrix4().fromArray(l.basis));
    let inv = pm.clone().invert(),
      origin = new T.Vector3(
        A.v(l, "ax"),
        A.v(l, "ay"),
        A.v(l, "az"),
      ).applyMatrix4(m),
      start = A.preview.screenLocal(c, null, t, ...norm(e), origin.z),
      pivot = proj(l, t, [A.v(l, "ax"), A.v(l, "ay"), A.v(l, "az")]),
      bounds = svg.getBoundingClientRect(),
      cx = bounds.x + pivot[0],
      cy = bounds.y + pivot[1],
      angle = Math.atan2(e.clientY - cy, e.clientX - cx),
      radius = Math.max(2, Math.hypot(e.clientX - cx, e.clientY - cy)),
      base = Object.fromEntries(
        ["x", "y", "z", "ax", "ay", "az", "sx", "sy", "sz", "rz"].map((k) => [
          k,
          A.v(l, k),
        ]),
      ),
      localStart = lc(l, e, base.az);
    A.begin();
    let others = A.selected
      .filter((i) => i !== l.id)
      .map((i) => c.layers.find((a) => a.id === i))
      .filter((a) => a && !a.locked)
      .map((a) => [a, A.v(a, "x"), A.v(a, "y")]);
    drag(
      e,
      (ev) => {
        let q = A.preview.screenLocal(c, null, t, ...norm(ev), origin.z);
        if (mode === "rotate")
          key(
            l,
            "rz",
            base.rz -
              ((Math.atan2(ev.clientY - cy, ev.clientX - cx) - angle) * 180) /
                Math.PI,
          );
        else if (mode === "scale") {
          let s = Math.hypot(ev.clientX - cx, ev.clientY - cy) / radius;
          for (let p of ["sx", "sy", "sz"]) key(l, p, base[p] * s);
        } else if (mode === "anchor") {
          let delta = new T.Vector3(...q).sub(new T.Vector3(...start)),
            inverse = m.clone().invert(),
            a = origin.clone().add(delta).applyMatrix4(inverse);
          ["ax", "ay", "az"].forEach((p, i) => key(l, p, a.toArray()[i]));
          let pa = origin.clone().add(delta).applyMatrix4(inv);
          ["x", "y", "z"].forEach((p, i) => key(l, p, pa.toArray()[i]));
        } else {
          let a = new T.Vector3(...start).applyMatrix4(inv),
            b = new T.Vector3(...q).applyMatrix4(inv).sub(a);
          ["x", "y", "z"].forEach((p, i) =>
            key(l, p, base[p] + b.toArray()[i]),
          );
          for (let [other, x, y] of others) {
            key(other, "x", x + b.x);
            key(other, "y", y + b.y);
          }
        }
        redraw();
      },
      () => A.refresh(true),
    );
  };
  svg.ondblclick = () => A.finishPath();
  svg.oncontextmenu = (e) => {
    e.preventDefault();
    let l = A.l,
      d = e.target.dataset;
    if (d.pt && l && !l.locked) {
      let [ci, pi] = d.pt.split(":").map(Number);
      let change = (mode) =>
        A.edit(() => {
          let paths = copy(shapePoints(l, A.t)),
            r = paths[ci],
            p = r[pi],
            a = r[(pi - 1 + r.length) % r.length],
            b = r[(pi + 1) % r.length];
          if (mode === "remove") {
            if (r.length > 2) r.splice(pi, 1);
          } else {
            let dx = mode === "smooth" ? (b[0] - a[0]) / 6 : 0,
              dy = mode === "smooth" ? (b[1] - a[1]) / 6 : 0;
            p.splice(2, 4, -dx, -dy, dx, dy);
          }
          updatePath(l, paths);
        });
      A.popup(e.clientX, e.clientY, [
        ["平滑切线", () => change("smooth")],
        ["转换为尖角", () => change("corner")],
        ["移除路径节点", () => change("remove")],
      ]);
      return;
    }
    let mask = l?.masks.find((m) => m.id === maskSession);
    if (mask && !l.locked && A.guide) {
      let pt = lc(l, e),
        q = [pt[0] - A.v(l, mask.id + "x"), pt[1] - A.v(l, mask.id + "y")];
      let change = (remove) =>
        A.edit(() => {
          let points = copy(
            shapePoints(
              { paths: [mask.points], pathKeys: mask.pathKeys },
              A.t,
            )[0],
          );
          if (remove) {
            if (points.length > 3) points.splice(+d.maskpt, 1);
          } else {
            let ds = points.map((a, i) => {
              let b = points[(i + 1) % points.length],
                dx = b[0] - a[0],
                dy = b[1] - a[1],
                u = clamp(
                  ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) /
                    (dx * dx + dy * dy || 1),
                );
              return Math.hypot(q[0] - a[0] - dx * u, q[1] - a[1] - dy * u);
            });
            points.splice(ds.indexOf(Math.min(...ds)) + 1, 0, q);
          }
          mask.points = points;
          if (mask.pathKeys?.length) {
            mask.pathKeys = mask.pathKeys
              .filter((k) => Math.abs(k.t - A.t) > 0.001)
              .concat({ t: A.t, paths: [copy(points)] })
              .sort((a, b) => a.t - b.t);
          }
        });
      A.popup(e.clientX, e.clientY, [
        ["插入蒙版顶点", () => change(false)],
        ...(d.maskpt != null ? [["删除蒙版顶点", () => change(true)]] : []),
        [
          "完成蒙版编辑",
          () => {
            maskSession = null;
            A.handles();
          },
        ],
      ]);
      return;
    }
    A.popup(e.clientX, e.clientY, [
      ["辅助线与控制柄", () => A.act("guides")],
      ["切换网格", () => A.act("grid")],
      ["完成路径", () => A.finishPath()],
      ["合成设置…", () => A.act("compSettings")],
    ]);
  };
}
